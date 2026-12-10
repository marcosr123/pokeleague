import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  RegistrationStatus,
  TournamentStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service';

const reservationDurationMs = 5 * 24 * 60 * 60 * 1000;
const maxTransactionAttempts = 3;

@Injectable()
export class RegistrationsService {
  constructor(private readonly prisma: PrismaService) {}

  async register(tournamentId: string, userId: string) {
    for (let attempt = 0; attempt < maxTransactionAttempts; attempt += 1) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            const now = new Date();
            const tournament = await tx.tournament.findUnique({
              where: { id: tournamentId },
              select: {
                id: true,
                startsAt: true,
                maxParticipants: true,
                entryFeeCents: true,
                status: true,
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

            const player = await tx.player.findUnique({
              where: { userId },
              select: { id: true },
            });
            if (!player) {
              throw new ForbiddenException(
                'É necessário possuir um perfil de jogador para se inscrever.',
              );
            }

            await tx.tournamentRegistration.updateMany({
              where: {
                tournamentId,
                status: RegistrationStatus.PENDING_PAYMENT,
                OR: [
                  { reservationExpiresAt: { lte: now } },
                  { reservationExpiresAt: null },
                ],
              },
              data: { status: RegistrationStatus.EXPIRED },
            });

            const existingRegistration =
              await tx.tournamentRegistration.findFirst({
                where: {
                  tournamentId,
                  playerId: player.id,
                  status: {
                    in: [
                      RegistrationStatus.PENDING_PAYMENT,
                      RegistrationStatus.CONFIRMED,
                    ],
                  },
                },
                select: { id: true },
              });

            if (existingRegistration) {
              throw new ConflictException(
                'O jogador já possui uma inscrição ativa neste torneio.',
              );
            }

            const occupiedSeats = await tx.tournamentRegistration.count({
              where: {
                tournamentId,
                OR: [
                  { status: RegistrationStatus.CONFIRMED },
                  {
                    status: RegistrationStatus.PENDING_PAYMENT,
                    reservationExpiresAt: { gt: now },
                  },
                ],
              },
            });

            if (occupiedSeats >= tournament.maxParticipants) {
              throw new ConflictException(
                'Não há vagas disponíveis neste torneio.',
              );
            }

            const isFree = tournament.entryFeeCents === 0;
            return tx.tournamentRegistration.create({
              data: {
                tournamentId,
                playerId: player.id,
                status: isFree
                  ? RegistrationStatus.CONFIRMED
                  : RegistrationStatus.PENDING_PAYMENT,
                entryFeeCents: tournament.entryFeeCents,
                reservationExpiresAt: isFree
                  ? null
                  : new Date(now.getTime() + reservationDurationMs),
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
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          },
        );
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2034'
        ) {
          if (attempt < maxTransactionAttempts - 1) {
            continue;
          }

          throw new ConflictException(
            'Não foi possível concluir a inscrição devido a uma atualização concorrente. Tente novamente.',
          );
        }

        throw error;
      }
    }

    throw new ConflictException('Não foi possível concluir a inscrição.');
  }
}
