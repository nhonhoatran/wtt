import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { invalidQuery, isUuid } from '../../common/crud/prisma-list-query.js';
import { PaginationLimitsService } from '../../common/pagination/pagination-limits.js';
import { parsePaginationQuery } from '../../common/pagination/pagination-query.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { requireAuthContext } from '../auth/auth-context.js';
import { MatchQueryService } from './match-query.service.js';

const QUERY_KEYS = new Set(['page', 'pageSize', 'q', 'status', 'eventId']);
const STATUSES = new Set(['OPEN', 'SCHEDULED', 'LIVE', 'OFFICIAL']);

@Controller('mobile/umpire/matches')
export class MobileUmpireMatchesController {
  constructor(private readonly matches: MatchQueryService, private readonly pagination: PaginationLimitsService) {}

  @Get()
  @RequirePermission('matches', 'list')
  async list(@Query() raw: Record<string, unknown>, @Req() req: Request) {
    if (Object.keys(raw).some((key) => !QUERY_KEYS.has(key))) throw invalidQuery('Unknown mobile match query');
    const status = raw.status ?? 'OPEN';
    const eventId = raw.eventId;
    if (typeof status !== 'string' || !STATUSES.has(status)) throw invalidQuery('Unknown status');
    if (eventId !== undefined && (typeof eventId !== 'string' || !isUuid(eventId))) throw invalidQuery('eventId must be an id');
    const query = parsePaginationQuery(raw, { sortable: [] }, await this.pagination.limits());
    query.filter = { status };
    return this.matches.listForMobile(query, requireAuthContext(req).user, eventId);
  }

  @Get(':id')
  @RequirePermission('matches', 'read')
  async detail(@Param('id') id: string, @Req() req: Request) {
    return { data: await this.matches.detailForMobile(id, requireAuthContext(req).user) };
  }
}
