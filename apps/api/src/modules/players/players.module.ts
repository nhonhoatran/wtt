import { Module } from '@nestjs/common';
import { RankingJobsModule } from '../ranking-jobs/ranking-jobs.module.js';
import { AdminPlayersController } from './admin-players.controller.js';
import { PlayerCreationService } from './player-creation.service.js';
import { PlayerIdentityController } from './player-identity.controller.js';
import { PlayerIdentityService } from './player-identity.service.js';
import { PlayerMergeService } from './player-merge.service.js';
import { PlayersService } from './players.service.js';

@Module({
  imports: [RankingJobsModule],
  controllers: [AdminPlayersController, PlayerIdentityController],
  providers: [PlayersService, PlayerMergeService, PlayerCreationService, PlayerIdentityService],
  exports: [PlayerCreationService],
})
export class PlayersModule {}
