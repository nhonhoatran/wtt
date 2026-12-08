import type { Prisma } from '@kamito/db';
import { UNIT_KINDS, type PublicUnitRankingContributor, type PublicUnitRankingRow } from '@kamito/shared';
import { storedUnitContributors } from '../ranking-snapshots/ranking-unit-contributors.js';
import { toPublicPlayer, type PublicPlayerRow } from '../public-players/public-player.serializer.js';

export const PUBLIC_UNIT_ROW_SELECT = {
  rank: true,
  previousRank: true,
  movement: true,
  points: true,
  playersCounted: true,
  unitCode: true,
  unitName: true,
  unitNameEn: true,
  unitKind: true,
  contributors: true,
} satisfies Prisma.RankingSnapshotUnitRowSelect;

export type UnitRankingRow = Prisma.RankingSnapshotUnitRowGetPayload<{ select: typeof PUBLIC_UNIT_ROW_SELECT }>;

/** Contributors listed per unit; the rest are only counted (`hiddenContributors`) to keep the page inside the transfer budget. */
export const PUBLIC_UNIT_CONTRIBUTORS_CAP = 30;

/** Frozen contributors are stored points-desc, so the cap keeps the best players (and, under top N, every counted one up to the cap). */
const shown = (row: UnitRankingRow) => storedUnitContributors(row.contributors).slice(0, PUBLIC_UNIT_CONTRIBUTORS_CAP);

export function contributorPlayerIds(rows: UnitRankingRow[]): string[] {
  return [...new Set(rows.flatMap((row) => shown(row).map((c) => c.playerId)))];
}

/** Contributors whose player row is gone are dropped rather than shown anonymously. */
export function toPublicUnitRankingRow(row: UnitRankingRow, players: ReadonlyMap<string, PublicPlayerRow>, mediaBase: string): PublicUnitRankingRow {
  const contributors = shown(row).flatMap((c): PublicUnitRankingContributor[] => {
    const player = players.get(c.playerId);
    return player ? [{ player: toPublicPlayer(player, mediaBase), points: c.points, results: c.results, counted: c.counted }] : [];
  });
  return {
    rank: row.rank,
    previousRank: row.previousRank,
    movement: row.movement,
    points: row.points,
    playersCounted: row.playersCounted,
    unit: { code: row.unitCode, name: row.unitName, nameEn: row.unitNameEn },
    unitKind: UNIT_KINDS.includes(row.unitKind) ? row.unitKind : 'CLUB',
    contributors,
    hiddenContributors: Math.max(0, storedUnitContributors(row.contributors).length - PUBLIC_UNIT_CONTRIBUTORS_CAP),
  };
}
