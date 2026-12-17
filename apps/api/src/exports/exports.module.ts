import { Module } from '@nestjs/common';
import { ExportsController } from './exports.controller';
import { ExportsService } from './exports.service';
import { StorageModule } from '../storage/storage.module';
import { StoresModule } from '../stores/stores.module';

@Module({
  imports: [StorageModule, StoresModule],
  controllers: [ExportsController],
  providers: [ExportsService],
})
export class ExportsModule {}
