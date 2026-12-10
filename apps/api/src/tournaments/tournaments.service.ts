import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  RegistrationStatus,
  StoreRole,
  TournamentStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service';
import { StoreAuthorizationService } from '../stores/store-authorization.service';
import { CreateTournamentDto } from './dto/create-tournament.dto';
import { UpdateTournamentStatusDto } from './dto/update-tournament-status.dto';
import { UpdateTournamentDto } from './dto/update-tournament.dto';

const tournamentManagerRoles = [
  StoreRole.STORE_OWNER,
  StoreRole.STORE_ORGANIZER,
] as const;

const allowedStatusTransitions: Record<
  TournamentStatus,
  readonly TournamentStatus[]
> = {
  [TournamentStatus.DRAFT]: [
    TournamentStatus.PUBLISHED,
    TournamentStatus.CANCELLED,
  ],
  [TournamentStatus.PUBLISHED]: [
    TournamentStatus.IN_PROGRESS,
    TournamentStatus.CANCELLED,
  ],
  [TournamentStatus.IN_PROGRESS]: [
    TournamentStatus.COMPLETED,
    TournamentStatus.CANCELLED,
  ],
  [TournamentStatus.COMPLETED]: [],
  [TournamentStatus.CANCELLED]: [],
};

@Injectable()
export class TournamentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeAuthorization: StoreAuthorizationService,
  ) {}

  create(dto: CreateTournamentDto, userId: string) {
    return this.runAuthorizedTransaction(async (tx) => {
      await this.storeAuthorization.assertMembershipRole(
        tx,
        dto.storeId,
        userId,
        tournamentManagerRoles,
      );

      return tx.tournament.create({
        data: {
          storeId: dto.storeId,
          name: dto.name.trim(),
          description: dto.description,
          startsAt: new Date(dto.startsAt),
          maxParticipants: dto.maxParticipants,
          entryFeeCents: dto.entryFeeCents,
          format: dto.format.trim(),
        },
        select: this.tournamentSelect,
      });
    });
  }

  findAll() {
    return this.prisma.tournament.findMany({
      where: { status: { not: TournamentStatus.DRAFT } },
      select: this.tournamentSelect,
      orderBy: { startsAt: 'asc' },
    });
  }

  async findOne(tournamentId: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const tournament = await tx.tournament.findUnique({
        where: { id: tournamentId },
        select: this.tournamentSelect,
      });

      if (!tournament) {
        throw new NotFoundException('Torneio não encontrado.');
      }

      if (tournament.status === TournamentStatus.DRAFT) {
        await this.storeAuthorization.assertMembershipRole(
          tx,
          tournament.storeId,
          userId,
          tournamentManagerRoles,
        );
      }

      return tournament;
    });
  }

  update(
    tournamentId: string,
    userId: string,
    dto: UpdateTournamentDto,
  ) {
    if (
      dto.name === undefined &&
      dto.description === undefined &&
      dto.startsAt === undefined &&
      dto.maxParticipants === undefined &&
      dto.entryFeeCents === undefined &&
      dto.format === undefined
    ) {
      throw new BadRequestException('Informe ao menos um campo para atualizar.');
    }

    return this.runAuthorizedTransaction(async (tx) => {
      const tournament = await tx.tournament.findUnique({
        where: { id: tournamentId },
        select: { storeId: true },
      });
      if (!tournament) {
        throw new NotFoundException('Torneio não encontrado.');
      }

      await this.storeAuthorization.assertMembershipRole(
        tx,
        tournament.storeId,
        userId,
        tournamentManagerRoles,
      );

      if (dto.maxParticipants !== undefined) {
        const activeRegistrations = await tx.tournamentRegistration.count({
          where: {
            tournamentId,
            OR: [
              { status: RegistrationStatus.CONFIRMED },
              {
                status: RegistrationStatus.PENDING_PAYMENT,
                reservationExpiresAt: { gt: new Date() },
              },
            ],
          },
        });

        if (dto.maxParticipants < activeRegistrations) {
          throw new ConflictException(
            'O limite não pode ser menor que as inscrições ativas.',
          );
        }
      }

      return tx.tournament.update({
        where: { id: tournamentId },
        data: {
          name: dto.name?.trim(),
          description: dto.description,
          startsAt: dto.startsAt ? new Date(dto.startsAt) : undefined,
          maxParticipants: dto.maxParticipants,
          entryFeeCents: dto.entryFeeCents,
          format: dto.format?.trim(),
        },
        select: this.tournamentSelect,
      });
    });
  }

  updateStatus(
    tournamentId: string,
    userId: string,
    dto: UpdateTournamentStatusDto,
  ) {
    return this.runAuthorizedTransaction(async (tx) => {
      const tournament = await tx.tournament.findUnique({
        where: { id: tournamentId },
        select: {
          storeId: true,
          status: true,
          startsAt: true,
        },
      });
      if (!tournament) {
        throw new NotFoundException('Torneio não encontrado.');
      }

      await this.storeAuthorization.assertMembershipRole(
        tx,
        tournament.storeId,
        userId,
        tournamentManagerRoles,
      );

      if (dto.status === tournament.status) {
        return tx.tournament.findUniqueOrThrow({
          where: { id: tournamentId },
          select: this.tournamentSelect,
        });
      }

      if (!allowedStatusTransitions[tournament.status].includes(dto.status)) {
        throw new BadRequestException('Transição de status não permitida.');
      }

      if (
        dto.status === TournamentStatus.PUBLISHED &&
        tournament.startsAt <= new Date()
      ) {
        throw new BadRequestException(
          'Não é possível publicar um torneio com data passada.',
        );
      }

      return tx.tournament.update({
        where: { id: tournamentId },
        data: { status: dto.status },
        select: this.tournamentSelect,
      });
    });
  }

  private readonly tournamentSelect = {
    id: true,
    storeId: true,
    name: true,
    description: true,
    startsAt: true,
    maxParticipants: true,
    entryFeeCents: true,
    format: true,
    status: true,
    createdAt: true,
    updatedAt: true,
    store: {
      select: {
        id: true,
        name: true,
        slug: true,
      },
    },
  } satisfies Prisma.TournamentSelect;

  private runAuthorizedTransaction<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma
      .$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      })
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2034'
        ) {
          throw new ConflictException(
            'A operação conflitou com uma alteração simultânea. Tente novamente.',
          );
        }

        throw error;
      });
  }
}
