import { Module } from '@nestjs/common';
import { AccountNoticesModule } from '../../account-notices/account-notices.module.js';
import { PlayersModule } from '../../players/players.module.js';
import { AdminPlayerClaimsController } from './admin-player-claims.controller.js';
import { NewProfileDecisionService } from './new-profile-decision.service.js';
import { PlayerClaimDecisionService } from './player-claim-decision.service.js';
import { PlayerClaimsQueryService } from './player-claims-query.service.js';

@Module({
  imports: [AccountNoticesModule, PlayersModule],
  controllers: [AdminPlayerClaimsController],
  providers: [PlayerClaimsQueryService, PlayerClaimDecisionService, NewProfileDecisionService],
})
export class AdminPlayerClaimsModule {}
