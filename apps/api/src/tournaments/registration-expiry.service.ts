import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RegistrationStatus, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service';
import { RegistrationsService } from './registrations.service';
import { lockTournamentForRegistration } from './registration-lock';

@Injectable()
export class RegistrationExpiryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registrationsService: RegistrationsService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async expirePendingRegistrations() {
    const tournaments = await this.prisma.tournamentRegistration.findMany({
      where: {
        status: RegistrationStatus.PENDING_PAYMENT,
        OR: [
          { reservationExpiresAt: { lte: new Date() } },
          { reservationExpiresAt: null },
          { paymentDeadline: { lte: new Date() } },
          { paymentDeadline: null },
        ],
      },
      distinct: ['tournamentId'],
      select: { tournamentId: true },
    });

    let expiredCount = 0;
    for (const { tournamentId } of tournaments) {
      const count = await this.prisma.$transaction(
        async (tx) => {
          await lockTournamentForRegistration(tx, tournamentId);
          const expired =
            await this.registrationsService.expireTournamentReservations(
              tx,
              tournamentId,
            );
          if (expired > 0) {
            await this.registrationsService.promoteNextWaitlisted(
              tx,
              tournamentId,
            );
          }
          return expired;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
      expiredCount += count;
    }

    return { count: expiredCount };
  }
}
