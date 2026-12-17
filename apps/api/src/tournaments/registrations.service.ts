import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PaymentStatus,
  Prisma,
  RegistrationStatus,
  TournamentStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service';
import { lockTournamentForRegistration } from './registration-lock';

const millisecondsPerHour = 60 * 60 * 1000;

@Injectable()
export class RegistrationsService {
  constructor(private readonly prisma: PrismaService) {}

  async promoteNextWaitlisted(
    tx: Prisma.TransactionClient,
    tournamentId: string,
    actorUserId?: string,
  ) {
    await lockTournamentForRegistration(tx, tournamentId);
    const tournament = await tx.tournament.findUnique({
      where: { id: tournamentId },
      select: {
        storeId: true,
        maxParticipants: true,
        entryFeeCents: true,
        paymentDeadlineHours: true,
      },
    });
    if (!tournament) return 0;

    const now = new Date();
    await this.expireTournamentReservations(tx, tournamentId, now);
    let occupiedSeats = await tx.tournamentRegistration.count({
      where: {
        tournamentId,
        OR: [
          { status: RegistrationStatus.CONFIRMED },
          {
            status: RegistrationStatus.PENDING_PAYMENT,
            reservationExpiresAt: { gt: now },
            paymentDeadline: { gt: now },
          },
        ],
      },
    });
    let promotedCount = 0;
    const isFree = tournament.entryFeeCents === 0;

    while (occupiedSeats < tournament.maxParticipants) {
      const next = await tx.tournamentRegistration.findFirst({
        where: { tournamentId, status: RegistrationStatus.WAITLIST },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });
      if (!next) break;

      const paymentDeadline = isFree
        ? null
        : new Date(now.getTime() + tournament.paymentDeadlineHours * millisecondsPerHour);
      const promotedStatus = isFree
        ? RegistrationStatus.CONFIRMED
        : RegistrationStatus.PENDING_PAYMENT;
      const updated = await tx.tournamentRegistration.updateMany({
        where: { id: next.id, status: RegistrationStatus.WAITLIST },
        data: {
          status: promotedStatus,
          reservationExpiresAt: paymentDeadline,
          paymentDeadline,
        },
      });
      if (updated.count === 0) continue;

      await tx.auditLog.create({
        data: {
          storeId: tournament.storeId,
          actorId: actorUserId ?? null,
          action: 'WAITLIST_PROMOTED',
          entityType: 'REGISTRATION',
          entityId: next.id,
          metadata: {
            from: RegistrationStatus.WAITLIST,
            to: promotedStatus,
          },
        },
      });
      occupiedSeats += 1;
      promotedCount += 1;
    }

    return promotedCount;
  }

  async expireTournamentReservations(
    tx: Prisma.TransactionClient,
    tournamentId: string,
    now = new Date(),
  ) {
    const tournament = await tx.tournament.findUnique({
      where: { id: tournamentId },
      select: { storeId: true },
    });
    if (!tournament) return 0;

    const expiredCandidates = await tx.tournamentRegistration.findMany({
      where: {
        tournamentId,
        status: RegistrationStatus.PENDING_PAYMENT,
        OR: [
          { reservationExpiresAt: { lte: now } },
          { reservationExpiresAt: null },
          { paymentDeadline: { lte: now } },
          { paymentDeadline: null },
        ],
      },
      select: { id: true },
    });
    const expiredIds: string[] = [];

    for (const candidate of expiredCandidates) {
      const updated = await tx.tournamentRegistration.updateMany({
        where: {
          id: candidate.id,
          status: RegistrationStatus.PENDING_PAYMENT,
          OR: [
            { reservationExpiresAt: { lte: now } },
            { reservationExpiresAt: null },
            { paymentDeadline: { lte: now } },
            { paymentDeadline: null },
          ],
        },
        data: {
          status: RegistrationStatus.EXPIRED,
          reservationExpiresAt: null,
        },
      });
      if (updated.count === 1) expiredIds.push(candidate.id);
    }

    if (expiredIds.length > 0) {
      await tx.auditLog.createMany({
        data: expiredIds.map((registrationId) => ({
          storeId: tournament.storeId,
          actorId: null,
          action: 'REGISTRATION_EXPIRED',
          entityType: 'REGISTRATION',
          entityId: registrationId,
          metadata: {
            from: RegistrationStatus.PENDING_PAYMENT,
            to: RegistrationStatus.EXPIRED,
          },
        })),
      });

      const expiredPayments = await tx.payment.findMany({
        where: {
          registrationId: { in: expiredIds },
          status: {
            in: [PaymentStatus.PENDING, PaymentStatus.UNDER_REVIEW],
          },
        },
        select: {
          id: true,
          registrationId: true,
          status: true,
        },
      });
      if (expiredPayments.length > 0) {
        await tx.payment.updateMany({
          where: {
            id: { in: expiredPayments.map(({ id }) => id) },
            status: {
              in: [PaymentStatus.PENDING, PaymentStatus.UNDER_REVIEW],
            },
          },
          data: { status: PaymentStatus.EXPIRED },
        });
        await tx.auditLog.createMany({
          data: expiredPayments.map((payment) => ({
            storeId: tournament.storeId,
            actorId: null,
            action: 'PAYMENT_EXPIRED',
            entityType: 'PAYMENT',
            entityId: payment.id,
            metadata: {
              registrationId: payment.registrationId,
              from: payment.status,
              to: PaymentStatus.EXPIRED,
            },
          })),
        });
      }
    }

    return expiredIds.length;
  }

  async findOne(registrationId: string, userId: string) {
    const registration = await this.prisma.tournamentRegistration.findUnique({
      where: { id: registrationId },
      include: { player: true, tournament: { include: { store: true } }, payments: true, deckList: true },
    });
    if (!registration || registration.player.userId !== userId) throw new NotFoundException('Inscrição não encontrada.');
    return registration;
  }

  async cancel(registrationId: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const initialRegistration = await tx.tournamentRegistration.findUnique({
        where: { id: registrationId },
        select: { tournamentId: true },
      });
      if (!initialRegistration) {
        throw new NotFoundException('Inscrição não encontrada.');
      }

      await lockTournamentForRegistration(tx, initialRegistration.tournamentId);
      const registration = await tx.tournamentRegistration.findUnique({
        where: { id: registrationId },
        include: { player: true, tournament: true },
      });
      if (!registration || registration.player.userId !== userId) {
        throw new NotFoundException('Inscrição não encontrada.');
      }
      if (
        registration.status === RegistrationStatus.EXPIRED ||
        registration.status === RegistrationStatus.CANCELLED
      ) {
        throw new ConflictException('Esta inscrição não pode ser cancelada.');
      }
      const cancelled = await tx.tournamentRegistration.update({
        where: { id: registrationId },
        data: { status: RegistrationStatus.CANCELLED, reservationExpiresAt: null },
      });
      await this.promoteNextWaitlisted(
        tx,
        registration.tournamentId,
        userId,
      );
      await tx.auditLog.create({
        data: {
          storeId: registration.tournament.storeId,
          actorId: userId,
          action: 'REGISTRATION_CANCELLED',
          entityType: 'REGISTRATION',
          entityId: registrationId,
        },
      });
      return cancelled;
    });
  }

  async register(tournamentId: string, userId: string) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await lockTournamentForRegistration(tx, tournamentId);
          const now = new Date();
          const tournament = await tx.tournament.findUnique({
            where: { id: tournamentId },
            select: {
              id: true,
              storeId: true,
              startsAt: true,
              registrationStartsAt: true,
              registrationEndsAt: true,
              maxParticipants: true,
              entryFeeCents: true,
              status: true,
              paymentDeadlineHours: true,
            },
          });

          if (!tournament) {
            throw new NotFoundException('Torneio não encontrado.');
          }

          if (
            tournament.status !== TournamentStatus.PUBLISHED ||
            tournament.startsAt <= now
          ) {
            throw new ConflictException(
              'Este torneio não está aceitando inscrições.',
            );
          }
          if (
            (tournament.registrationStartsAt &&
              tournament.registrationStartsAt > now) ||
            (tournament.registrationEndsAt &&
              tournament.registrationEndsAt <= now)
          ) {
            throw new ConflictException(
              'A inscrição não está aberta neste período.',
            );
          }

          const player = await tx.player.findUnique({
            where: { userId },
            select: { id: true },
          });
          if (!player) {
            throw new ForbiddenException(
              'É necessário possuir um perfil de jogador para se inscrever.',
            );
          }

          const existingRegistration =
            await tx.tournamentRegistration.findFirst({
              where: {
                tournamentId,
                playerId: player.id,
              },
              select: { id: true },
            });

          if (existingRegistration) {
            throw new ConflictException(
              'O jogador já possui uma inscrição neste torneio.',
            );
          }

          await this.expireTournamentReservations(tx, tournamentId, now);
          await this.promoteNextWaitlisted(tx, tournamentId, userId);

          const occupiedSeats = await tx.tournamentRegistration.count({
            where: {
              tournamentId,
              OR: [
                { status: RegistrationStatus.CONFIRMED },
                {
                  status: RegistrationStatus.PENDING_PAYMENT,
                  reservationExpiresAt: { gt: now },
                  paymentDeadline: { gt: now },
                },
              ],
            },
          });

          const isFree = tournament.entryFeeCents === 0;
          const isWaitlisted = occupiedSeats >= tournament.maxParticipants;
          const paymentDeadline =
            isFree || isWaitlisted
              ? null
              : new Date(
                  now.getTime() +
                    tournament.paymentDeadlineHours * millisecondsPerHour,
                );
          const playerSnapshot = await tx.player.findUnique({
            where: { id: player.id },
            select: {
              firstName: true,
              lastName: true,
              birthYear: true,
              playId: true,
            },
          });
          const registration = await tx.tournamentRegistration.create({
            data: {
              tournamentId,
              playerId: player.id,
              firstNameSnapshot: playerSnapshot?.firstName,
              lastNameSnapshot: playerSnapshot?.lastName,
              birthYearSnapshot: playerSnapshot?.birthYear,
              playIdSnapshot: playerSnapshot?.playId,
              status: isWaitlisted
                ? RegistrationStatus.WAITLIST
                : isFree
                  ? RegistrationStatus.CONFIRMED
                  : RegistrationStatus.PENDING_PAYMENT,
              entryFeeCents: tournament.entryFeeCents,
              reservationExpiresAt: paymentDeadline,
              paymentDeadline,
            },
            select: {
              id: true,
              tournamentId: true,
              playerId: true,
              status: true,
              entryFeeCents: true,
              reservationExpiresAt: true,
              createdAt: true,
            },
          });
          await tx.auditLog.create({
            data: {
              storeId: tournament.storeId,
              actorId: userId,
              action: 'REGISTRATION_CREATED',
              entityType: 'REGISTRATION',
              entityId: registration.id,
              metadata: { tournamentId, status: registration.status },
            },
          });
          return registration;
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'O jogador já possui uma inscrição neste torneio.',
        );
      }
      throw error;
    }
  }
}
