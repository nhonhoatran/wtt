import { Injectable } from '@nestjs/common';
import { publicPlayerIdFromSlug, tournamentSettings, type PublicPlayerResults } from '@kamito/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { pageWindow, parsePublicPage } from '../public-scope/public-query-params.js';
import { AppSettingsService } from '../settings/app-settings.service.js';
import { PUBLIC_PROFILE_WHERE } from './public-players.query.js';
import { PUBLIC_PLAYER_MATCH_SELECT, toPublicPlayerMatch } from './public-player-matches.js';
import { publicPlayerResultsWhere } from './public-player-results-where.js';

@Injectable()
export class PublicPlayerResultsQuery {
  constructor(private readonly prisma: PrismaService, private readonly settings: AppSettingsService) {}

  async results(slug: string, pageParam: unknown): Promise<PublicPlayerResults | null> {
    const id = publicPlayerIdFromSlug(slug);
    const player = await this.prisma.player.findFirst({ where: { ...PUBLIC_PROFILE_WHERE, ...(id ? { id } : { slug }) }, select: { id: true } });
    if (!player) return null;
    const page = parsePublicPage(pageParam);
    const pageSize = await this.settings.get(tournamentSettings.publicListPageSize);
    const where = publicPlayerResultsWhere(player.id);
    const [rows, total] = await Promise.all([
      this.prisma.match.findMany({
        where,
        select: PUBLIC_PLAYER_MATCH_SELECT,
        orderBy: [{ officialAt: { sort: 'desc', nulls: 'last' } }, { eventId: 'asc' }, { matchNo: 'desc' }],
        ...pageWindow(page, pageSize),
      }),
      this.prisma.match.count({ where }),
    ]);
    return { items: rows.map(toPublicPlayerMatch), page, pageSize, total };
  }
}
