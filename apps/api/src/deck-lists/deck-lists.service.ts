import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { basename, extname } from 'node:path';
import {
  DeckListStatus,
  Prisma,
  RegistrationStatus,
  StoreRole,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { StoreAuthorizationService } from '../stores/store-authorization.service';

const maximumDeckListSize = 15 * 1024 * 1024;
const deckListVersionSelect = {
  id: true,
  version: true,
  originalName: true,
  mimeType: true,
  fileSize: true,
  sha256: true,
  uploadedById: true,
  createdAt: true,
  uploadedBy: { select: { id: true, name: true } },
} satisfies Prisma.DeckListVersionSelect;

@Injectable()
export class DeckListsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: StoreAuthorizationService,
    private readonly storage: StorageService,
  ) {}

  async upload(
    registrationId: string,
    userId: string,
    file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Deck list é obrigatória.');

    const originalName = basename(file.originalname);
    const mimeType = file.mimetype.split(';', 1)[0].trim().toLowerCase();
    if (
      extname(originalName).toLowerCase() !== '.txt' ||
      mimeType !== 'text/plain'
    ) {
      throw new BadRequestException('Envie um arquivo TXT com MIME text/plain.');
    }
    if (file.size <= 0 || file.size > maximumDeckListSize) {
      throw new BadRequestException(
        'O arquivo deve ter até 15 MB e não pode ser vazio.',
      );
    }
    try {
      this.storage.validateContent(file.buffer, mimeType);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error
          ? error.message
          : 'Conteúdo da deck list inválido.',
      );
    }

    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    let savedKey: string | undefined;

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "TournamentRegistration"
          WHERE "id" = ${registrationId}
          FOR UPDATE
        `;

        const registration = await tx.tournamentRegistration.findUnique({
          where: { id: registrationId },
          include: {
            player: true,
            tournament: true,
            deckList: {
              include: {
                versions: {
                  orderBy: { version: 'desc' },
                  take: 1,
                },
              },
            },
          },
        });
        if (!registration || registration.player.userId !== userId) {
          throw new NotFoundException('Inscrição não encontrada.');
        }
        if (!registration.tournament.requiresDeckList) {
          throw new BadRequestException(
            'Este torneio não exige deck list.',
          );
        }
        if (
          registration.status === RegistrationStatus.CANCELLED ||
          registration.status === RegistrationStatus.EXPIRED
        ) {
          throw new ForbiddenException('A inscrição não está ativa.');
        }
        const now = new Date();
        if (
          registration.status === RegistrationStatus.PENDING_PAYMENT &&
          (!registration.reservationExpiresAt ||
            registration.reservationExpiresAt <= now ||
            !registration.paymentDeadline ||
            registration.paymentDeadline <= now)
        ) {
          throw new ForbiddenException(
            'A reserva da inscrição expirou.',
          );
        }
        if (
          registration.tournament.deckListDeadline &&
          registration.tournament.deckListDeadline <= now
        ) {
          throw new ForbiddenException(
            'O prazo para envio de deck list expirou.',
          );
        }

        const key = await this.storage.save(
          'deck-lists',
          originalName,
          file.buffer,
        );
        savedKey = key;
        const currentFileData = {
          fileKey: key,
          originalName,
          mimeType,
          fileSize: file.size,
          status: DeckListStatus.SUBMITTED,
        };
        const deckList = registration.deckList
          ? await tx.deckList.update({
              where: { id: registration.deckList.id },
              data: currentFileData,
            })
          : await tx.deckList.create({
              data: { registrationId, ...currentFileData },
            });
        const version = (registration.deckList?.versions[0]?.version ?? 0) + 1;
        const versionRecord = await tx.deckListVersion.create({
          data: {
            deckListId: deckList.id,
            version,
            fileKey: key,
            originalName,
            mimeType,
            fileSize: file.size,
            sha256,
            uploadedById: userId,
          },
          select: deckListVersionSelect,
        });
        await tx.auditLog.create({
          data: {
            storeId: registration.tournament.storeId,
            actorId: userId,
            action: registration.deckList
              ? 'DECK_LIST_REPLACED'
              : 'DECK_LIST_UPLOADED',
            entityType: 'DECK_LIST',
            entityId: deckList.id,
            metadata: {
              registrationId,
              version,
              fileName: originalName,
              fileSize: file.size,
              sha256,
            },
          },
        });

        return {
          id: deckList.id,
          registrationId: deckList.registrationId,
          originalName: deckList.originalName,
          mimeType: deckList.mimeType,
          fileSize: deckList.fileSize,
          status: deckList.status,
          submittedAt: deckList.submittedAt,
          updatedAt: deckList.updatedAt,
          versions: [versionRecord],
        };
      });
    } catch (error) {
      if (savedKey) await this.storage.remove(savedKey);
      throw error;
    }
  }

  async getForRegistration(registrationId: string, userId: string) {
    const registration = await this.findAuthorizedRegistration(
      registrationId,
      userId,
    );
    const deckList = registration.deckList;
    if (!deckList) throw new NotFoundException('Deck list não enviada.');
    const versions = await this.prisma.deckListVersion.findMany({
      where: { deckListId: deckList.id },
      orderBy: { version: 'asc' },
      select: deckListVersionSelect,
    });

    return {
      id: deckList.id,
      registrationId: deckList.registrationId,
      originalName: deckList.originalName,
      mimeType: deckList.mimeType,
      fileSize: deckList.fileSize,
      status: deckList.status,
      submittedAt: deckList.submittedAt,
      updatedAt: deckList.updatedAt,
      versions,
    };
  }

  async downloadForTournament(tournamentId: string, userId: string) {
    const tournament = await this.prisma.tournament.findUnique({
      where: { id: tournamentId },
      select: { storeId: true },
    });
    if (!tournament) throw new NotFoundException('Torneio não encontrado.');
    await this.auth.assertMembershipRole(
      this.prisma,
      tournament.storeId,
      userId,
      [
        StoreRole.STORE_OWNER,
        StoreRole.STORE_ORGANIZER,
        StoreRole.STORE_JUDGE,
      ],
    );

    return this.prisma.deckList.findMany({
      where: { registration: { tournamentId } },
      orderBy: { submittedAt: 'asc' },
      select: {
        id: true,
        registrationId: true,
        originalName: true,
        mimeType: true,
        fileSize: true,
        status: true,
        submittedAt: true,
        updatedAt: true,
        versions: {
          orderBy: { version: 'asc' },
          select: deckListVersionSelect,
        },
        registration: {
          select: {
            id: true,
            player: {
              select: {
                firstName: true,
                lastName: true,
                playId: true,
              },
            },
          },
        },
      },
    });
  }

  async content(registrationId: string, userId: string) {
    const registration = await this.findAuthorizedRegistration(
      registrationId,
      userId,
    );
    const deckList = registration.deckList;
    if (!deckList) throw new NotFoundException('Deck list não enviada.');
    const buffer = await this.storage.read(deckList.fileKey);
    await this.prisma.auditLog.create({
      data: {
        storeId: registration.tournament.storeId,
        actorId: userId,
        action: 'DECK_LIST_DOWNLOADED',
        entityType: 'DECK_LIST',
        entityId: deckList.id,
      },
    });
    return {
      buffer,
      name: deckList.originalName,
      mime: deckList.mimeType,
    };
  }

  async versionContent(
    registrationId: string,
    userId: string,
    version: number,
  ) {
    if (!Number.isInteger(version) || version < 1) {
      throw new NotFoundException('Versão da deck list não encontrada.');
    }
    const registration = await this.findAuthorizedRegistration(
      registrationId,
      userId,
    );
    const deckList = registration.deckList;
    if (!deckList) throw new NotFoundException('Deck list não enviada.');
    const deckListVersion = await this.prisma.deckListVersion.findFirst({
      where: { deckListId: deckList.id, version },
      select: {
        fileKey: true,
        originalName: true,
        mimeType: true,
      },
    });
    if (!deckListVersion) {
      throw new NotFoundException('Versão da deck list não encontrada.');
    }
    const buffer = await this.storage.read(deckListVersion.fileKey);
    await this.prisma.auditLog.create({
      data: {
        storeId: registration.tournament.storeId,
        actorId: userId,
        action: 'DECK_LIST_VERSION_DOWNLOADED',
        entityType: 'DECK_LIST',
        entityId: deckList.id,
        metadata: { registrationId, version },
      },
    });
    return {
      buffer,
      name: deckListVersion.originalName,
      mime: deckListVersion.mimeType,
    };
  }

  private async findAuthorizedRegistration(
    registrationId: string,
    userId: string,
  ) {
    const registration = await this.prisma.tournamentRegistration.findUnique({
      where: { id: registrationId },
      include: { player: true, tournament: true, deckList: true },
    });
    if (!registration) throw new NotFoundException('Inscrição não encontrada.');

    if (registration.player.userId !== userId) {
      await this.auth.assertMembershipRole(
        this.prisma,
        registration.tournament.storeId,
        userId,
        [
          StoreRole.STORE_OWNER,
          StoreRole.STORE_ORGANIZER,
          StoreRole.STORE_JUDGE,
        ],
      );
    }
    if (!registration.deckList) {
      throw new NotFoundException('Deck list não enviada.');
    }
    return registration;
  }
}
