import { Module } from '@nestjs/common';
import { DeckListsController } from './deck-lists.controller';
import { DeckListsService } from './deck-lists.service';
import { StorageModule } from '../storage/storage.module';
import { StoresModule } from '../stores/stores.module';

@Module({
  imports: [StorageModule, StoresModule],
  controllers: [DeckListsController],
  providers: [DeckListsService],
})
export class DeckListsModule {}
