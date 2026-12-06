import { Injectable } from '@nestjs/common';
import { Prisma } from '@kamito/db';
import { publicPlayerIdFromSlug, tournamentSettings, type PublicPlayerResults } from '@kamito/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { pageWindow, parsePublicPage } from '../public-scope/public-query-params.js';
import { AppSettingsService } from '../settings/app-settings.service.js';
import { PUBLIC_PROFILE_WHERE } from '../public-scope/public-player-privacy.js';
import { PUBLIC_PLAYER_MATCH_SELECT, toPublicPlayerMatch } from './public-player-matches.js';
import { publicPlayerEntryIds, publicPlayerResultsByEntriesWhere } from './public-player-results-where.js';

const REPEATABLE_READ = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead } as const;

@Injectable()
export class PublicPlayerResultsQuery {
  constructor(private readonly prisma: PrismaService, private readonly settings: AppSettingsService) {}

  async results(slug: string, pageParam: unknown): Promise<PublicPlayerResults | null> {
    const id = publicPlayerIdFromSlug(slug);
    const player = await this.prisma.player.findFirst({ where: { ...PUBLIC_PROFILE_WHERE, ...(id ? { id } : { slug }) }, select: { id: true } });
    if (!player) return null;
    const page = parsePublicPage(pageParam);
    const pageSize = await this.settings.get(tournamentSettings.publicListPageSize);
    const entryIds = await publicPlayerEntryIds(this.prisma, player.id);
    if (!entryIds.length) return { items: [], page, pageSize, total: 0 };
    const where = publicPlayerResultsByEntriesWhere(entryIds);
    // Page and total come from one REPEATABLE READ snapshot.
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.match.findMany({
        where,
        select: PUBLIC_PLAYER_MATCH_SELECT,
        orderBy: [{ officialAt: { sort: 'desc', nulls: 'last' } }, { eventId: 'asc' }, { matchNo: 'desc' }],
        ...pageWindow(page, pageSize),
      }),
      this.prisma.match.count({ where }),
    ], REPEATABLE_READ);
    return { items: rows.map(toPublicPlayerMatch), page, pageSize, total };
  }
}
