import { Module } from '@nestjs/common';
import { MatchesModule } from '../matches/matches.module.js';
import { AdminOfficialsController } from './admin-officials.controller.js';
import { OfficialsService } from './officials.service.js';
import { UmpireAssignmentService } from './umpire-assignment.service.js';

@Module({
  imports: [MatchesModule],
  controllers: [AdminOfficialsController],
  providers: [OfficialsService, UmpireAssignmentService],
})
export class OfficialsModule {}
