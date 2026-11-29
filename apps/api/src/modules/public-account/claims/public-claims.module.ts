import { Module } from '@nestjs/common';
import { PublicAuthModule } from '../../public-auth/public-auth.module.js';
import { NewProfileClaimsService } from './new-profile-claims.service.js';
import { PlayerClaimsService } from './player-claims.service.js';
import { PlayerLookupService } from './player-lookup.service.js';
import { PublicClaimsController } from './public-claims.controller.js';

@Module({
  imports: [PublicAuthModule],
  controllers: [PublicClaimsController],
  providers: [PlayerLookupService, PlayerClaimsService, NewProfileClaimsService],
})
export class PublicClaimsModule {}
