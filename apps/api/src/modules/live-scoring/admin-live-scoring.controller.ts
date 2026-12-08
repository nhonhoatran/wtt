import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { livePointsBody } from '@kamito/shared';
import { parseBody } from '../../common/validation/parse-body.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { requireAuthContext } from '../auth/auth-context.js';
import type { MatchActor } from '../match-results/match-write-scope.js';
import { LivePointService } from './live-point.service.js';

const actorOf = (req: Request): MatchActor => {
  const { id, role } = requireAuthContext(req).user;
  return { id, role };
};

/** Point-by-point scoring for the umpire's phone (Event.liveScoringMode = POINT). */
@Controller('admin/matches')
export class AdminLiveScoringController {
  constructor(private readonly points: LivePointService) {}

  @Get(':id/live')
  @RequirePermission('matches', 'read')
  state(@Param('id') id: string, @Req() req: Request) {
    return this.points.state(id, actorOf(req));
  }

  @Post(':id/points')
  @HttpCode(200)
  @RequirePermission('matches', 'update')
  apply(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.points.apply(id, parseBody(livePointsBody, body), actorOf(req));
  }
}
