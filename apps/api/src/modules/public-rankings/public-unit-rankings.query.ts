import { Inject, Injectable } from '@nestjs/common';
import { tournamentSettings, type PublicUnitRankingList } from '@kamito/shared';
import { API_ENV } from '../../common/config/app-config.module.js';
import type { ApiEnv } from '../../common/config/env-schema.js';
import { mediaPublicBaseUrl } from '../media/media-dtos.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { dateOnly } from '../public-events/public-event.serializer.js';
import { pageWindow, parsePublicPage } from '../public-scope/public-query-params.js';
import { AppSettingsService } from '../settings/app-settings.service.js';
import { PUBLIC_RANKING_LIST_SELECT, toPublicRankingList } from './public-ranking.serializer.js';
import { publicPageSize, SNAPSHOT_ORDER, type PublicRankingParams } from './public-rankings.query.js';
import { UNIT_ROW_ORDER } from '../ranking-snapshots/ranking-unit-contributors.js';
import { PUBLIC_PLAYER_SELECT } from '../public-players/public-player.serializer.js';
import { contributorPlayerIds, PUBLIC_UNIT_ROW_SELECT, toPublicUnitRankingRow } from './public-unit-ranking.serializer.js';

/** Unit table of the latest PUBLISHED snapshot of a list; null (404) when the list is inactive or the table is off. */
@Injectable()
export class PublicUnitRankingsQuery {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: AppSettingsService,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  async list(code: string, query: Pick<PublicRankingParams, 'page' | 'pageSize'>): Promise<PublicUnitRankingList | null> {
    const list = await this.prisma.rankingList.findFirst({
      where: { code, isActive: true, unitTableEnabled: true },
      select: {
        ...PUBLIC_RANKING_LIST_SELECT,
        unitAggregation: true,
        unitTopN: true,
        snapshots: { where: { status: 'PUBLISHED' }, orderBy: [...SNAPSHOT_ORDER], take: 1, select: { id: true, asOfDate: true, publishedAt: true, unitAggregation: true, unitTopN: true } },
      },
    });
    if (!list) return null;
    const page = parsePublicPage(query.page);
    const pageSize = publicPageSize(query.pageSize, await this.settings.get(tournamentSettings.publicListPageSize));
    const snapshot = list.snapshots[0];
    // The rule is frozen on the snapshot; the live list is only the fallback for snapshots built before it was stored.
    const aggregation = snapshot?.unitAggregation ?? list.unitAggregation;
    const rule = { aggregation, topN: aggregation === 'TOP_N' ? (snapshot?.unitAggregation ? snapshot.unitTopN : list.unitTopN) : null };
    const head = { list: toPublicRankingList(list), page, pageSize, ...rule };
    if (!snapshot) return { ...head, asOfDate: null, publishedAt: null, items: [], total: 0 };

    const where = { snapshotId: snapshot.id };
    const [rows, total] = await Promise.all([
      this.prisma.rankingSnapshotUnitRow.findMany({ where, select: PUBLIC_UNIT_ROW_SELECT, orderBy: [...UNIT_ROW_ORDER], ...pageWindow(page, pageSize) }),
      this.prisma.rankingSnapshotUnitRow.count({ where }),
    ]);
    const ids = contributorPlayerIds(rows);
    const players = ids.length ? await this.prisma.player.findMany({ where: { id: { in: ids } }, select: PUBLIC_PLAYER_SELECT }) : [];
    const byId = new Map(players.map((player) => [player.id, player]));
    const base = mediaPublicBaseUrl(this.env);
    return {
      ...head,
      asOfDate: dateOnly(snapshot.asOfDate),
      publishedAt: snapshot.publishedAt?.toISOString() ?? null,
      items: rows.map((row) => toPublicUnitRankingRow(row, byId, base)),
      total,
    };
  }
}
