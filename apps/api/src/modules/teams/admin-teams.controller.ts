import { Body, Controller, Delete, Param, Patch, Post, Put, Req } from '@nestjs/common';
import { addTeamMemberBody, createTeamEntryBody, setTeamCaptainBody, updateTeamBody } from '@kamito/shared';
import type { Request } from 'express';
import { parseBody } from '../../common/validation/parse-body.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { requireAuthContext } from '../auth/auth-context.js';
import { TeamEntryService } from './team-entry.service.js';
import { TeamRosterService } from './team-roster.service.js';

/** Team entries and rosters (W7); every write needs tournaments.update and is audited. */
@Controller('admin')
export class AdminTeamsController {
  constructor(
    private readonly entries: TeamEntryService,
    private readonly roster: TeamRosterService,
  ) {}

  @Post('sub-events/:subEventId/team-entries')
  @RequirePermission('tournaments', 'update')
  create(@Param('subEventId') subEventId: string, @Body() body: unknown) {
    return this.entries.create(subEventId, parseBody(createTeamEntryBody, body));
  }

  @Patch('entries/:entryId/team')
  @RequirePermission('tournaments', 'update')
  update(@Param('entryId') entryId: string, @Body() body: unknown) {
    return this.entries.update(entryId, parseBody(updateTeamBody, body));
  }

  @Post('entries/:entryId/team-members')
  @RequirePermission('tournaments', 'update')
  addMember(@Param('entryId') entryId: string, @Body() body: unknown, @Req() req: Request) {
    return this.roster.addMember(entryId, parseBody(addTeamMemberBody, body), requireAuthContext(req).user.role);
  }

  @Delete('entries/:entryId/team-members/:playerId')
  @RequirePermission('tournaments', 'update')
  removeMember(@Param('entryId') entryId: string, @Param('playerId') playerId: string) {
    return this.roster.removeMember(entryId, playerId);
  }

  @Put('entries/:entryId/team-captain')
  @RequirePermission('tournaments', 'update')
  setCaptain(@Param('entryId') entryId: string, @Body() body: unknown) {
    return this.roster.setCaptain(entryId, parseBody(setTeamCaptainBody, body).playerId);
  }
}
