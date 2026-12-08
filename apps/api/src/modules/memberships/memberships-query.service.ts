import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import {
  currentMembershipYear,
  MEMBERSHIP_FILTER_STATUSES,
  MEMBERSHIP_YEAR_MAX,
  MEMBERSHIP_YEAR_MIN,
  membershipCodeInText,
  membershipSettings,
  normalizeMembershipCode,
  normalizePersonName,
  normalizeStoredMembershipCode,
  paymentSettings,
  tournamentSettings,
  type PaginationQueryShape,
} from '@kamito/shared';
import { z } from 'zod';
import { toPaginatedResult } from '../../common/pagination/pagination-query.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppSettingsService } from '../settings/app-settings.service.js';
import { toMembershipRow } from './membership-view.js';

export const MEMBERSHIP_FILTER_KEYS = ['year', 'status', 'code'] as const;

const listFilter = z.object({
  year: z.coerce.number().int().min(MEMBERSHIP_YEAR_MIN).max(MEMBERSHIP_YEAR_MAX).optional(),
  status: z.enum(MEMBERSHIP_FILTER_STATUSES).optional(),
  code: z.string().trim().optional(),
});

/** Validates the `filter[...]` values the admin data provider sends (already whitelisted by the pagination parser). */
export function parseMembershipFilter(raw: Record<string, string>) {
  const parsed = listFilter.safeParse(raw);
  if (!parsed.success) {
    const fields = Object.fromEntries(parsed.error.issues.map((issue) => [issue.path.join('.'), issue.message]));
    throw new BadRequestException({ code: 'INVALID_QUERY', message: 'Invalid membership filter', fields });
  }
  return parsed.data;
}

type Filter = ReturnType<typeof parseMembershipFilter>;

/** The code a bank line or typed text stands for (current prefix, then any stored full code); null matches nothing. */
function codeOf(input: string, prefix: string): string | null {
  return normalizeMembershipCode(input, prefix) ?? normalizeStoredMembershipCode(input) ?? membershipCodeInText(input, prefix);
}

@Injectable()
export class MembershipsQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: AppSettingsService,
  ) {}

  /**
   * Active, not-merged players with the year's row (LEFT JOIN: status NONE when absent). A bank-line code is unique across years, so a
   * code search ignores the year and answers with the row of the year that code belongs to.
   */
  async list(filter: Filter, page: PaginationQueryShape) {
    const [prefix, zone, fee] = await this.settings.getMany([paymentSettings.paymentMemoPrefix, tournamentSettings.defaultTimezone, membershipSettings.membershipFeeVnd]);
    const year = filter.year ?? currentMembershipYear(new Date(), zone);
    const code = filter.code ? codeOf(filter.code, prefix) : undefined;
    const byCode = Boolean(filter.code);
    const rowFilter = byCode ? { paymentCode: code ?? '' } : { year };
    // A typed code that cannot be a code, or a NONE filter next to a code (a code always has a row), matches nothing.
    const nothing = byCode && (!code || filter.status === 'NONE');
    const status = filter.status && filter.status !== 'NONE' ? { status: filter.status } : {};
    const q = page.q ? normalizePersonName(page.q) : '';
    const where: Prisma.PlayerWhereInput = {
      isActive: true,
      mergedIntoId: null,
      ...(nothing && { id: { in: [] } }),
      ...(filter.status === 'NONE' && !byCode ? { memberships: { none: { year } } } : (filter.status || byCode) && { memberships: { some: { ...rowFilter, ...status } } }),
      ...(page.q && { OR: [{ code: { contains: page.q, mode: 'insensitive' as const } }, ...(q ? [{ normalizedName: { contains: q } }] : [])] }),
    };
    const [players, total] = await this.prisma.$transaction([
      this.prisma.player.findMany({
        where,
        select: { id: true, code: true, fullName: true, memberships: { where: rowFilter } },
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        skip: (page.page - 1) * page.pageSize,
        take: page.pageSize,
      }),
      this.prisma.player.count({ where }),
    ]);
    const rows = players.map((player) => toMembershipRow(player, year, player.memberships[0], fee));
    return { ...toPaginatedResult(rows, total, page), year: byCode ? (rows[0]?.year ?? year) : year };
  }
}
