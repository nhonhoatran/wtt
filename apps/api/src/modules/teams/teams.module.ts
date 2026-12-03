import { Module } from '@nestjs/common';
import { EntriesModule } from '../entries/entries.module.js';
import { AdminTeamsController } from './admin-teams.controller.js';
import { TeamEntryService } from './team-entry.service.js';
import { TeamRosterService } from './team-roster.service.js';

@Module({
  imports: [EntriesModule],
  controllers: [AdminTeamsController],
  providers: [TeamEntryService, TeamRosterService],
})
export class TeamsModule {}
