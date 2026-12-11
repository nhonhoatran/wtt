import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { livePointsBody } from '@kamito/shared';
import type { Request } from 'express';
import { parseBody } from '../../common/validation/parse-body.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { requireAuthContext } from '../auth/auth-context.js';
import { assertMobileMatchReadable } from '../matches/mobile-match-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LivePointService } from './live-point.service.js';

@Controller('mobile/umpire/matches')
export class MobileUmpireLiveController {
  constructor(private readonly points: LivePointService, private readonly prisma: PrismaService) {}

  @Get(':id/live')
  @RequirePermission('matches', 'read')
  async state(@Param('id') id: string, @Req() req: Request) {
    const actor = requireAuthContext(req).user;
    await assertMobileMatchReadable(this.prisma, id, actor);
    return this.points.state(id, actor, { publishedOnly: true });
  }

  @Post(':id/points')
  @HttpCode(200)
  @RequirePermission('matches', 'update')
  async apply(@Param('id') id: string, @Body() raw: unknown, @Req() req: Request) {
    const actor = requireAuthContext(req).user;
    await assertMobileMatchReadable(this.prisma, id, actor);
    return this.points.apply(id, parseBody(livePointsBody, raw), actor);
  }
}
