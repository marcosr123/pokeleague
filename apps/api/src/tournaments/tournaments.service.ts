import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PlatformRole,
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
import { lockTournamentForRegistration } from './registration-lock';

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
    this.validateTournamentDates(dto.startsAt, dto.registrationStartsAt, dto.registrationEndsAt, dto.deckListDeadline);
    return this.runAuthorizedTransaction(async (tx) => {
      await this.storeAuthorization.assertMembershipRole(
        tx,
        dto.storeId,
        userId,
        tournamentManagerRoles,
      );

      const tournament = await tx.tournament.create({
        data: {
          storeId: dto.storeId,
          name: dto.name.trim(),
          slug: dto.slug || this.slugify(dto.name),
          description: dto.description,
          eventType: dto.eventType,
          startsAt: new Date(dto.startsAt),
          registrationStartsAt: dto.registrationStartsAt ? new Date(dto.registrationStartsAt) : null,
          registrationEndsAt: dto.registrationEndsAt ? new Date(dto.registrationEndsAt) : null,
          maxParticipants: dto.maxParticipants,
          entryFeeCents: dto.entryFeeCents,
          format: dto.format.trim(),
          requiresDeckList: dto.requiresDeckList ?? false,
          deckListDeadline: dto.deckListDeadline ? new Date(dto.deckListDeadline) : null,
          paymentDeadlineHours: dto.paymentDeadlineHours ?? 120,
        },
        select: this.tournamentSelect,
      });
      await tx.auditLog.create({
        data: {
          storeId: dto.storeId,
          actorId: userId,
          action: 'TOURNAMENT_CREATED',
          entityType: 'TOURNAMENT',
          entityId: tournament.id,
          metadata: { name: dto.name, startsAt: dto.startsAt },
        },
      });
      return tournament;
    });
  }

  findAll() {
    return this.prisma.tournament.findMany({
      where: { status: { not: TournamentStatus.DRAFT } },
      select: this.tournamentSelect,
      orderBy: { startsAt: 'asc' },
    });
  }

  findForStore(storeId: string, userId: string) {
    return this.runAuthorizedTransaction(async (tx) => {
      await this.storeAuthorization.assertMembershipRole(
        tx,
        storeId,
        userId,
        [
          StoreRole.STORE_OWNER,
          StoreRole.STORE_ORGANIZER,
          StoreRole.STORE_FINANCE,
          StoreRole.STORE_JUDGE,
        ],
      );
      const actor = await tx.user.findUnique({
        where: { id: userId },
        select: { platformRole: true },
      });
      const membership =
        actor?.platformRole === PlatformRole.PLATFORM_ADMIN
          ? null
          : await tx.storeMember.findUnique({
              where: { storeId_userId: { storeId, userId } },
              select: { role: true },
            });
      const canViewDrafts =
        actor?.platformRole === PlatformRole.PLATFORM_ADMIN ||
        membership?.role === StoreRole.STORE_OWNER ||
        membership?.role === StoreRole.STORE_ORGANIZER;

      return tx.tournament.findMany({
        where: {
          storeId,
          ...(canViewDrafts
            ? {}
            : { status: { not: TournamentStatus.DRAFT } }),
        },
        select: this.tournamentSelect,
        orderBy: { startsAt: 'asc' },
      });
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
      dto.format === undefined &&
      dto.eventType === undefined &&
      dto.registrationStartsAt === undefined &&
      dto.registrationEndsAt === undefined &&
      dto.requiresDeckList === undefined &&
      dto.deckListDeadline === undefined &&
      dto.paymentDeadlineHours === undefined
    ) {
      throw new BadRequestException('Informe ao menos um campo para atualizar.');
    }

    return this.runAuthorizedTransaction(async (tx) => {
      await lockTournamentForRegistration(tx, tournamentId);
      const tournament = await tx.tournament.findUnique({
        where: { id: tournamentId },
        select: {
          storeId: true,
          startsAt: true,
          registrationStartsAt: true,
          registrationEndsAt: true,
          deckListDeadline: true,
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

      const nextStartsAt = dto.startsAt ? new Date(dto.startsAt) : tournament.startsAt;
      const nextRegistrationStartsAt =
        dto.registrationStartsAt === null
          ? null
          : dto.registrationStartsAt
            ? new Date(dto.registrationStartsAt)
            : tournament.registrationStartsAt;
      const nextRegistrationEndsAt =
        dto.registrationEndsAt === null
          ? null
          : dto.registrationEndsAt
            ? new Date(dto.registrationEndsAt)
            : tournament.registrationEndsAt;
      const nextDeckListDeadline =
        dto.deckListDeadline === null
          ? null
          : dto.deckListDeadline
            ? new Date(dto.deckListDeadline)
            : tournament.deckListDeadline;
      this.validateTournamentDates(
        nextStartsAt.toISOString(),
        nextRegistrationStartsAt?.toISOString(),
        nextRegistrationEndsAt?.toISOString(),
        nextDeckListDeadline?.toISOString(),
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
                paymentDeadline: { gt: new Date() },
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

      const updated = await tx.tournament.update({
        where: { id: tournamentId },
        data: {
          name: dto.name?.trim(),
          description: dto.description,
          startsAt: dto.startsAt ? new Date(dto.startsAt) : undefined,
          maxParticipants: dto.maxParticipants,
          entryFeeCents: dto.entryFeeCents,
          format: dto.format?.trim(),
          eventType: dto.eventType,
          registrationStartsAt: dto.registrationStartsAt === null
            ? null
            : dto.registrationStartsAt
              ? new Date(dto.registrationStartsAt)
              : undefined,
          registrationEndsAt: dto.registrationEndsAt === null
            ? null
            : dto.registrationEndsAt
              ? new Date(dto.registrationEndsAt)
              : undefined,
          requiresDeckList: dto.requiresDeckList,
          deckListDeadline: dto.deckListDeadline === null
            ? null
            : dto.deckListDeadline
              ? new Date(dto.deckListDeadline)
              : undefined,
          paymentDeadlineHours: dto.paymentDeadlineHours,
        },
        select: this.tournamentSelect,
      });
      await tx.auditLog.create({
        data: {
          storeId: tournament.storeId,
          actorId: userId,
          action: 'TOURNAMENT_UPDATED',
          entityType: 'TOURNAMENT',
          entityId: tournamentId,
          metadata: dto as unknown as Prisma.InputJsonObject,
        },
      });
      return updated;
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

      const updated = await tx.tournament.update({
        where: { id: tournamentId },
        data: { status: dto.status },
        select: this.tournamentSelect,
      });
      await tx.auditLog.create({
        data: {
          storeId: tournament.storeId,
          actorId: userId,
          action: 'TOURNAMENT_STATUS_CHANGED',
          entityType: 'TOURNAMENT',
          entityId: tournamentId,
          metadata: { from: tournament.status, to: dto.status },
        },
      });
      return updated;
    });
  }

  async findParticipants(
    tournamentId: string,
    userId: string,
    status?: RegistrationStatus,
  ) {
    return this.runAuthorizedTransaction(async (tx) => {
      const tournament = await tx.tournament.findUnique({
        where: { id: tournamentId },
        select: { storeId: true },
      });
      if (!tournament) throw new NotFoundException('Torneio não encontrado.');
      await this.storeAuthorization.assertMembershipRole(
        tx,
        tournament.storeId,
        userId,
        [
          StoreRole.STORE_OWNER,
          StoreRole.STORE_ORGANIZER,
          StoreRole.STORE_FINANCE,
          StoreRole.STORE_JUDGE,
        ],
      );
      const actor = await tx.user.findUnique({
        where: { id: userId },
        select: { platformRole: true },
      });
      const membership =
        actor?.platformRole === PlatformRole.PLATFORM_ADMIN
          ? null
          : await tx.storeMember.findUnique({
              where: {
                storeId_userId: {
                  storeId: tournament.storeId,
                  userId,
                },
              },
              select: { role: true },
            });
      const canViewFinancialDetails =
        actor?.platformRole === PlatformRole.PLATFORM_ADMIN ||
        membership?.role === StoreRole.STORE_OWNER ||
        membership?.role === StoreRole.STORE_FINANCE;

      return tx.tournamentRegistration.findMany({
        where: {
          tournamentId,
          ...(status ? { status } : {}),
        },
        select: {
          id: true,
          status: true,
          firstNameSnapshot: true,
          lastNameSnapshot: true,
          birthYearSnapshot: true,
          playIdSnapshot: true,
          entryFeeCents: true,
          ...(canViewFinancialDetails ? { paymentDeadline: true } : {}),
          createdAt: true,
          player: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              birthYear: true,
              playId: true,
              user: { select: { id: true, name: true, email: true } },
            },
          },
          ...(canViewFinancialDetails
            ? {
                payments: {
                  orderBy: { createdAt: 'desc' as const },
                  take: 1,
                  select: {
                    id: true,
                    status: true,
                    proofOriginalName: true,
                    reviewedAt: true,
                  },
                },
              }
            : {}),
        },
        orderBy: { createdAt: 'asc' },
      });
    });
  }

  private readonly tournamentSelect = {
    id: true,
    storeId: true,
    name: true,
    slug: true,
    description: true,
    eventType: true,
    startsAt: true,
    registrationStartsAt: true,
    registrationEndsAt: true,
    maxParticipants: true,
    entryFeeCents: true,
    format: true,
    requiresDeckList: true,
    deckListDeadline: true,
    paymentDeadlineHours: true,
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

  private validateTournamentDates(
    startsAt: string,
    registrationStartsAt?: string,
    registrationEndsAt?: string,
    deckListDeadline?: string,
  ) {
    const starts = new Date(startsAt);
    const registrationStart = registrationStartsAt ? new Date(registrationStartsAt) : null;
    const registrationEnd = registrationEndsAt ? new Date(registrationEndsAt) : null;
    const deckDeadline = deckListDeadline ? new Date(deckListDeadline) : null;

    if (registrationStart && registrationEnd && registrationStart >= registrationEnd) {
      throw new BadRequestException('A abertura das inscrições deve anteceder o fim das inscrições.');
    }
    if (registrationEnd && registrationEnd > starts) {
      throw new BadRequestException('O fim das inscrições não pode ser posterior ao início do torneio.');
    }
    if (deckDeadline && deckDeadline > starts) {
      throw new BadRequestException('O prazo da deck list não pode ser posterior ao início do torneio.');
    }
  }

  private slugify(value: string) {
    return value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100) || 'torneio';
  }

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
