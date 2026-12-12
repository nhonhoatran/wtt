import { Module } from '@nestjs/common';
import { AdminMatchesController } from './admin-matches.controller.js';
import { SchedulingModule } from '../scheduling/scheduling.module.js';
import { MatchQueryService } from './match-query.service.js';
import { MatchStreamController } from './match-stream.controller.js';
import { MatchStreamService } from './match-stream.service.js';
import { MobileUmpireMatchesController } from './mobile-umpire-matches.controller.js';

@Module({
  imports: [SchedulingModule],
  controllers: [AdminMatchesController, MatchStreamController, MobileUmpireMatchesController],
  providers: [MatchQueryService, MatchStreamService],
  exports: [MatchQueryService],
})
export class MatchesModule {}
