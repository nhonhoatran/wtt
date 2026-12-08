import { Module } from '@nestjs/common';
import { PublicAuthModule } from '../../public-auth/public-auth.module.js';
import { SchedulingModule } from '../../scheduling/scheduling.module.js';
import { AccountMatchesService } from './account-matches.service.js';
import { PublicAccountMatchesController } from './public-account-matches.controller.js';

@Module({
  imports: [PublicAuthModule, SchedulingModule],
  controllers: [PublicAccountMatchesController],
  providers: [AccountMatchesService],
})
export class PublicAccountMatchesModule {}
