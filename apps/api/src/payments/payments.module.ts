import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { StorageModule } from '../storage/storage.module';
import { StoresModule } from '../stores/stores.module';

@Module({
  imports: [StorageModule, StoresModule],
  controllers: [PaymentsController],
  providers: [PaymentsService],
})
export class PaymentsModule {}
