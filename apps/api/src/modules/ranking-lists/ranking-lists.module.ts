import { Module } from '@nestjs/common';
import { AdminRankingListsController } from './admin-ranking-lists.controller.js';
import { RankingListsService } from './ranking-lists.service.js';

@Module({
  controllers: [AdminRankingListsController],
  providers: [RankingListsService],
  exports: [RankingListsService],
})
export class RankingListsModule {}
