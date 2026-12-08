import type { Prisma } from '@kamito/db';
import { UNIT_KINDS, type PublicUnitRankingContributor, type PublicUnitRankingRow } from '@kamito/shared';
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

interface StoredContributor {
  playerId: string;
  points: number;
  results: number;
  counted: boolean;
}

/** The frozen contributor JSON is untrusted: each field is checked, no key is spread. */
export function storedContributors(raw: Prisma.JsonValue): StoredContributor[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    const { playerId, points, results, counted } = value;
    if (typeof playerId !== 'string' || typeof points !== 'number' || typeof results !== 'number' || typeof counted !== 'boolean') return [];
    return [{ playerId, points, results, counted }];
  });
}

export function contributorPlayerIds(rows: UnitRankingRow[]): string[] {
  return [...new Set(rows.flatMap((row) => storedContributors(row.contributors).map((c) => c.playerId)))];
}

/** Contributors whose player row is gone are dropped rather than shown anonymously. */
export function toPublicUnitRankingRow(row: UnitRankingRow, players: ReadonlyMap<string, PublicPlayerRow>, mediaBase: string): PublicUnitRankingRow {
  const contributors = storedContributors(row.contributors).flatMap((c): PublicUnitRankingContributor[] => {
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
  };
}
