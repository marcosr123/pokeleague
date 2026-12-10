import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RegistrationStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class RegistrationExpiryService {
  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  expirePendingRegistrations() {
    return this.prisma.tournamentRegistration.updateMany({
      where: {
        status: RegistrationStatus.PENDING_PAYMENT,
        reservationExpiresAt: { lte: new Date() },
      },
      data: { status: RegistrationStatus.EXPIRED },
    });
  }
}
