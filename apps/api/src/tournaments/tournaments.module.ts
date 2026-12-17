import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { StoresModule } from '../stores/stores.module';
import { RegistrationExpiryService } from './registration-expiry.service';
import { RegistrationsService } from './registrations.service';
import { TournamentsController } from './tournaments.controller';
import { TournamentsService } from './tournaments.service';
import { PublicTournamentsController } from './public-tournaments.controller';

@Module({
  imports: [AuthModule, PrismaModule, StoresModule],
  controllers: [TournamentsController, PublicTournamentsController],
  providers: [
    TournamentsService,
    RegistrationsService,
    RegistrationExpiryService,
  ],
})
export class TournamentsModule {}
