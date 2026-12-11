import { Module } from '@nestjs/common';
import { GroupsModule } from '../groups/groups.module.js';
import { AdminLiveScoringController } from './admin-live-scoring.controller.js';
import { LivePointService } from './live-point.service.js';
import { LiveScoreQuery } from './live-score.query.js';
import { MobileUmpireLiveController } from './mobile-umpire-live.controller.js';

@Module({
  imports: [GroupsModule],
  controllers: [AdminLiveScoringController, MobileUmpireLiveController],
  providers: [LivePointService, LiveScoreQuery],
  exports: [LiveScoreQuery],
})
export class LiveScoringModule {}
