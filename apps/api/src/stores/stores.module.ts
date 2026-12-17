import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { StoreAuthorizationService } from './store-authorization.service';
import { StoresController } from './stores.controller';
import { StoresService } from './stores.service';
import { PublicStoresController } from './public-stores.controller';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [StoresController, PublicStoresController],
  providers: [StoresService, StoreAuthorizationService],
  exports: [StoreAuthorizationService],
})
export class StoresModule {}
