import { Module } from '@nestjs/common';
import { RankingEnqueueService } from './ranking-enqueue.service.js';

/** The ranking queue producer only. The admin recompute route lives in RankingRecomputeModule (it needs the runner, whose module imports this one). */
@Module({
  providers: [RankingEnqueueService],
  exports: [RankingEnqueueService],
})
export class RankingJobsModule {}
