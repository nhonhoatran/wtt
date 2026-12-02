import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { matchScopeOf } from '@kamito/shared';
import { parseBody } from '../../common/validation/parse-body.js';
import { checkInNotAllowed } from '../match-results/match-result-errors.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { requireAuthContext } from '../auth/auth-context.js';
import { EventCheckInService } from './event-check-in.service.js';
import { checkInBody, playerSearchQuery } from './event-player-dtos.js';
import { EventPlayerOverviewQuery } from './event-player-overview.query.js';
import { EventPlayerSearchQuery } from './event-player-search.query.js';

/** Match-day desk: find a player of the event, see their entries and slots, mark them present. */
@Controller('admin/events/:eventId/players')
export class AdminEventPlayersController {
  constructor(
    private readonly search: EventPlayerSearchQuery,
    private readonly overview: EventPlayerOverviewQuery,
    private readonly checkIn: EventCheckInService,
  ) {}

  @Get()
  @RequirePermission('matches', 'list')
  list(@Param('eventId') eventId: string, @Query() raw: Record<string, unknown>) {
    return this.search.search(eventId, parseBody(playerSearchQuery, raw).q);
  }

  @Get(':playerId')
  @RequirePermission('matches', 'list')
  get(@Param('eventId') eventId: string, @Param('playerId') playerId: string) {
    return this.overview.get(eventId, playerId);
  }

  @Post(':playerId/check-in')
  @HttpCode(200)
  @RequirePermission('matches', 'update')
  setCheckIn(@Param('eventId') eventId: string, @Param('playerId') playerId: string, @Body() body: unknown, @Req() req: Request) {
    const { id: actorId, role } = requireAuthContext(req).user;
    // Check-in is a desk decision: an umpire (assigned scope) holds matches.update only for score entry.
    if (matchScopeOf(role) === 'assigned') throw checkInNotAllowed();
    return this.checkIn.set(eventId, playerId, parseBody(checkInBody, body).present, actorId);
  }
}
