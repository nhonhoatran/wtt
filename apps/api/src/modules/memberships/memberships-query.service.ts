import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import {
  currentMembershipYear,
  MEMBERSHIP_FILTER_STATUSES,
  MEMBERSHIP_YEAR_MAX,
  MEMBERSHIP_YEAR_MIN,
  membershipCodeInText,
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

  /** Active, not-merged players with the year's row (LEFT JOIN: status NONE when absent). */
  async list(filter: Filter, page: PaginationQueryShape) {
    const [prefix, zone] = await Promise.all([this.settings.get(paymentSettings.paymentMemoPrefix), this.settings.get(tournamentSettings.defaultTimezone)]);
    const year = filter.year ?? currentMembershipYear(new Date(), zone);
    const code = filter.code ? codeOf(filter.code, prefix) : undefined;
    const inYear = { year, ...(filter.status && filter.status !== 'NONE' && { status: filter.status }), ...(code && { paymentCode: code }) };
    const q = page.q ? normalizePersonName(page.q) : '';
    const where: Prisma.PlayerWhereInput = {
      isActive: true,
      mergedIntoId: null,
      // A typed code that cannot be a code matches nothing (an empty page, not a 400).
      ...(filter.code && !code && { id: { in: [] } }),
      ...(filter.status === 'NONE' ? { memberships: { none: { year } } } : (filter.status || code) && { memberships: { some: inYear } }),
      ...(page.q && { OR: [{ code: { contains: page.q, mode: 'insensitive' as const } }, ...(q ? [{ normalizedName: { contains: q } }] : [])] }),
    };
    const [players, total] = await this.prisma.$transaction([
      this.prisma.player.findMany({
        where,
        select: { id: true, code: true, fullName: true, memberships: { where: { year } } },
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        skip: (page.page - 1) * page.pageSize,
        take: page.pageSize,
      }),
      this.prisma.player.count({ where }),
    ]);
    return { ...toPaginatedResult(players.map((player) => toMembershipRow(player, year, player.memberships[0])), total, page), year };
  }
}
