import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { claimDecisionBody, claimLinkBody, claimRevokeBody, newProfileCreatePlayerBody } from '@kamito/shared';
import type { Request } from 'express';
import { PaginationLimitsService } from '../../../common/pagination/pagination-limits.js';
import { parsePaginationQuery } from '../../../common/pagination/pagination-query.js';
import { parseBody } from '../../../common/validation/parse-body.js';
import { RequirePermission } from '../../access-control/access-decorators.js';
import { requireAuthContext } from '../../auth/auth-context.js';
import { NewProfileDecisionService } from './new-profile-decision.service.js';
import { PlayerClaimDecisionService } from './player-claim-decision.service.js';
import { claimListFilters, PlayerClaimsQueryService } from './player-claims-query.service.js';

const LIST_RULES = { sortable: ['createdAt'], filterable: ['status', 'kind'] } as const;
const adminId = (req: Request) => requireAuthContext(req).user.id;

/** Lists show visitor emails, so even reads need `players.update` (ADMIN only). */
@Controller('admin/player-claims')
export class AdminPlayerClaimsController {
  constructor(
    private readonly query: PlayerClaimsQueryService,
    private readonly decisions: PlayerClaimDecisionService,
    private readonly newProfiles: NewProfileDecisionService,
    private readonly pagination: PaginationLimitsService,
  ) {}

  @Get()
  @RequirePermission('players', 'update')
  async list(@Query() raw: Record<string, unknown>) {
    const query = parsePaginationQuery(raw, LIST_RULES, await this.pagination.limits());
    return this.query.list(query, parseBody(claimListFilters, query.filter));
  }

  @Get(':id/review')
  @RequirePermission('players', 'update')
  review(@Param('id') id: string) {
    return this.query.review(id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermission('players', 'update')
  approve(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.decisions.approve(id, adminId(req), parseBody(claimDecisionBody, body));
  }

  @Post(':id/reject')
  @HttpCode(200)
  @RequirePermission('players', 'update')
  reject(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.decisions.reject(id, adminId(req), parseBody(claimDecisionBody, body));
  }

  @Post(':id/revoke')
  @HttpCode(200)
  @RequirePermission('players', 'update')
  revoke(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.decisions.revoke(id, adminId(req), parseBody(claimRevokeBody, body));
  }

  @Post(':id/link')
  @HttpCode(200)
  @RequirePermission('players', 'update')
  link(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.newProfiles.link(id, adminId(req), parseBody(claimLinkBody, body));
  }

  @Post(':id/create-player')
  @HttpCode(200)
  @RequirePermission('players', 'create')
  createPlayer(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.newProfiles.createPlayer(id, adminId(req), parseBody(newProfileCreatePlayerBody, body));
  }
}
