import { Body, Controller, Get, HttpCode, Post, Query, Req } from '@nestjs/common';
import { membershipBulkBody, membershipCancelCodeBody, membershipPaidBody, membershipUndoBody, membershipWaiveBody } from '@kamito/shared';
import type { Request } from 'express';
import { PaginationLimitsService } from '../../common/pagination/pagination-limits.js';
import { parsePaginationQuery } from '../../common/pagination/pagination-query.js';
import { parseBody } from '../../common/validation/parse-body.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { requireAuthContext } from '../auth/auth-context.js';
import { MEMBERSHIP_FILTER_KEYS, MembershipsQueryService, parseMembershipFilter } from './memberships-query.service.js';
import { MembershipsService, type ChangeInput } from './memberships.service.js';

const adminId = (req: Request) => requireAuthContext(req).user.id;

/**
 * Annual membership, marked by hand like registration payments: the same permission (`tournaments.update`, ADMIN only today).
 * Even the list needs it, because it shows who paid and the bank-statement codes.
 */
@Controller('admin/memberships')
export class AdminMembershipsController {
  constructor(
    private readonly query: MembershipsQueryService,
    private readonly memberships: MembershipsService,
    private readonly pagination: PaginationLimitsService,
  ) {}

  @Get()
  @RequirePermission('tournaments', 'update')
  async list(@Query() raw: Record<string, unknown>) {
    const page = parsePaginationQuery(raw, { sortable: [], filterable: MEMBERSHIP_FILTER_KEYS }, await this.pagination.limits());
    // The year may come as `?year=` or as `filter[year]` (the admin data provider sends filters).
    const year: Record<string, string> = typeof raw.year === 'string' ? { year: raw.year } : {};
    return this.query.list(parseMembershipFilter({ ...year, ...page.filter }), page);
  }

  @Post('paid')
  @HttpCode(200)
  @RequirePermission('tournaments', 'update')
  async paid(@Body() body: unknown, @Req() req: Request) {
    const { playerId, year, paidAt, note } = parseBody(membershipPaidBody, body);
    const { data } = await this.memberships.mark(adminId(req), { playerId, year }, { status: 'PAID', day: paidAt, note });
    return { data };
  }

  @Post('waive')
  @HttpCode(200)
  @RequirePermission('tournaments', 'update')
  async waive(@Body() body: unknown, @Req() req: Request) {
    const { playerId, year, note } = parseBody(membershipWaiveBody, body);
    const { data } = await this.memberships.mark(adminId(req), { playerId, year }, { status: 'WAIVED', note });
    return { data };
  }

  @Post('undo')
  @HttpCode(200)
  @RequirePermission('tournaments', 'update')
  async undo(@Body() body: unknown, @Req() req: Request) {
    const { playerId, year } = parseBody(membershipUndoBody, body);
    const { data } = await this.memberships.mark(adminId(req), { playerId, year }, { status: 'PENDING' });
    return { data };
  }

  /** Clears the unconfirmed transfer code of a PENDING row (only when BTC is sure no money came with it). */
  @Post('cancel-code')
  @HttpCode(200)
  @RequirePermission('tournaments', 'update')
  async cancelCode(@Body() body: unknown, @Req() req: Request) {
    const { playerId, year } = parseBody(membershipCancelCodeBody, body);
    const { data } = await this.memberships.cancelCode(adminId(req), { playerId, year });
    return { data };
  }

  @Post('bulk')
  @HttpCode(200)
  @RequirePermission('tournaments', 'update')
  bulk(@Body() body: unknown, @Req() req: Request) {
    const input = parseBody(membershipBulkBody, body);
    const change: ChangeInput = input.action === 'PAID' ? { status: 'PAID', note: input.note } : { status: 'WAIVED', note: input.note };
    return this.memberships.bulk(adminId(req), input.year, input.playerIds, change);
  }
}
