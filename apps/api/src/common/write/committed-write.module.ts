import { Global, Module } from '@nestjs/common';
import { RankingJobsModule } from '../../modules/ranking-jobs/ranking-jobs.module.js';
import { CommittedWriteRunner } from './committed-write-runner.js';

/** Global so admin services inject the runner without importing it. A provider of RankingJobsModule must not inject it (module cycle) without forwardRef. */
@Global()
@Module({ imports: [RankingJobsModule], providers: [CommittedWriteRunner], exports: [CommittedWriteRunner] })
export class CommittedWriteModule {}
