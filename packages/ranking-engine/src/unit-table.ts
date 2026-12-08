import type { IsoDate } from './types.js';

export type UnitAggregation = 'ALL' | 'TOP_N';
/** PER_PLAYER: every player counts (default). ONCE_PER_UNIT: a same-unit doubles pair counts once. */
export type UnitPairCounting = 'PER_PLAYER' | 'ONCE_PER_UNIT';

/** One dated stint of a player in a unit; `toDate` null = still open. */
export interface UnitStint {
  unitId: string;
  fromDate: IsoDate;
  toDate: IsoDate | null;
}

export interface UnitInfo {
  id: string;
  code: string;
  name: string;
  nameEn: string | null;
  kind: string;
  /** false = hidden unit; undefined is treated as visible. */
  isActive?: boolean;
}

export interface UnitLedgerRow {
  id: string;
  playerId: string;
  points: number;
  earnedAt: IsoDate;
  expiresAt: IsoDate;
  /** Unit of the entry the points came from; null for MANUAL rows and entries without a unit. */
  entryUnitId: string | null;
  /** Entry the points came from; same entry + same unit with two players = a doubles pair. */
  entryId?: string | null;
}

/** Unit the points count for: the entry unit, else the stint covering `earnedAt` (inclusive), else null. */
export function attributeLedgerUnit(row: UnitLedgerRow, stints: readonly UnitStint[]): string | null {
  if (row.entryUnitId) return row.entryUnitId;
  return stintUnitAt(stints, row.earnedAt);
}

/** Unit of the stint covering `date` (inclusive at both ends), else null. */
export function stintUnitAt(stints: readonly UnitStint[], date: IsoDate): string | null {
  const stint = stints.find((s) => s.fromDate <= date && (s.toDate === null || date <= s.toDate));
  return stint?.unitId ?? null;
}

export interface UnitContributor {
  playerId: string;
  points: number;
  results: number;
  counted: boolean;
}

export interface UnitSnapshotRowDraft {
  unitId: string;
  unitCode: string;
  unitName: string;
  unitNameEn: string | null;
  unitKind: string;
  rank: number;
  previousRank: number | null;
  movement: number | null;
  points: number;
  playersCounted: number;
  contributors: UnitContributor[];
}
