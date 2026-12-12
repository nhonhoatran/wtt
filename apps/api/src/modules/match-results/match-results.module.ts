import { Module } from '@nestjs/common';
import { RankingJobsModule } from '../ranking-jobs/ranking-jobs.module.js';
import { GroupsModule } from '../groups/groups.module.js';
import { MatchesModule } from '../matches/matches.module.js';
import { AdminMatchResultsController } from './admin-match-results.controller.js';
import { MatchAmendService } from './match-amend.service.js';
import { MatchFinishService } from './match-finish.service.js';
import { MatchProgressService } from './match-progress.service.js';
import { MatchReopenService } from './match-reopen.service.js';
import { MatchResultService } from './match-result.service.js';
import { MatchWriteRunner } from './match-write-runner.js';
import { TieLineupService } from './tie-lineup.service.js';
import { TieRubberService } from './tie-rubber.service.js';
import { TieSidesService } from './tie-sides.service.js';
import { MobileUmpireResultsController } from './mobile-umpire-results.controller.js';

@Module({
  imports: [MatchesModule, GroupsModule, RankingJobsModule],
  controllers: [AdminMatchResultsController, MobileUmpireResultsController],
  providers: [MatchWriteRunner, MatchResultService, MatchProgressService, MatchFinishService, MatchAmendService, MatchReopenService, TieLineupService, TieRubberService, TieSidesService],
})
export class MatchResultsModule {}
