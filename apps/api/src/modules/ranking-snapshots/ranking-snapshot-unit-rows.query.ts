import { Injectable, NotFoundException } from '@nestjs/common';
import type { PaginationQueryShape } from '@kamito/shared';
import { toPaginatedResult } from '../../common/pagination/pagination-query.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { storedUnitContributors, UNIT_ROW_ORDER } from './ranking-unit-contributors.js';

export const RANKING_UNIT_ROWS_RULES = { sortable: ['rank', 'points', 'movement', 'playersCounted'], filterable: [] as string[] } as const;

@Injectable()
export class RankingSnapshotUnitRowsQuery {
  constructor(private readonly prisma: PrismaService) {}

  /** Unit rows of one snapshot with contributor names, for the admin preview. */
  async rows(snapshotId: string, query: PaginationQueryShape) {
    const snapshot = await this.prisma.rankingSnapshot.findUnique({ where: { id: snapshotId }, select: { id: true } });
    if (!snapshot) throw new NotFoundException({ code: 'RANKING_SNAPSHOT_NOT_FOUND', message: 'Không tìm thấy bản chốt' });
    const q = query.q;
    const contains = (field: string) => ({ [field]: { contains: q, mode: 'insensitive' as const } });
    const where = { snapshotId, ...(q && { OR: [contains('unitName'), contains('unitCode')] }) };
    const sort = query.sort ?? { field: 'rank', direction: 'asc' as const };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.rankingSnapshotUnitRow.findMany({
        where,
        orderBy: [{ [sort.field]: sort.direction }, ...UNIT_ROW_ORDER.filter((o) => !(sort.field in o))],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.rankingSnapshotUnitRow.count({ where }),
    ]);
    const parsed = data.map((row) => ({ row, contributors: storedUnitContributors(row.contributors) }));
    const playerIds = [...new Set(parsed.flatMap((p) => p.contributors.map((c) => c.playerId)))];
    const players = playerIds.length
      ? await this.prisma.player.findMany({ where: { id: { in: playerIds } }, select: { id: true, code: true, fullName: true } })
      : [];
    const byId = new Map(players.map((player) => [player.id, player]));
    const items = parsed.map(({ row, contributors }) => ({
      ...row,
      contributors: contributors.map((c) => ({ ...c, player: byId.get(c.playerId) ?? null })),
    }));
    return toPaginatedResult(items, total, query);
  }
}
