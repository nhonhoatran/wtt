import { Module } from '@nestjs/common';
import { AdminRankingJobsController } from './admin-ranking-jobs.controller.js';
import { RankingJobsModule } from './ranking-jobs.module.js';
import { RankingRecomputeRequestService } from './ranking-recompute-request.service.js';

@Module({
  imports: [RankingJobsModule],
  controllers: [AdminRankingJobsController],
  providers: [RankingRecomputeRequestService],
})
export class RankingRecomputeModule {}
