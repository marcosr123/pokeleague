import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '../prisma/prisma.module';
import { HealthModule } from '../health/health.module';
import { UsersModule } from '../users/users.module';
import { AuthModule } from '../auth/auth.module';
import { StoresModule } from '../stores/stores.module';
import { ScheduleModule } from '@nestjs/schedule';
import { TournamentsModule } from '../tournaments/tournaments.module';
import { PaymentsModule } from '../payments/payments.module';
import { DeckListsModule } from '../deck-lists/deck-lists.module';
import { ExportsModule } from '../exports/exports.module';
import { PlayersModule } from '../players/players.module';
import { CommonModule } from '../common/common.module';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { validateEnvironment } from '../config/environment';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
    }),
    CommonModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    PrismaModule,
    HealthModule,
    UsersModule,
    AuthModule,
    StoresModule,
    ScheduleModule.forRoot(),
    TournamentsModule,
    PlayersModule,
    PaymentsModule,
    DeckListsModule,
    ExportsModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
