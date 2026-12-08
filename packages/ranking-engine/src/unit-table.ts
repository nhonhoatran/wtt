import type { IsoDate } from './types.js';

export type UnitAggregation = 'ALL' | 'TOP_N';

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
}

export interface UnitLedgerRow {
  id: string;
  playerId: string;
  points: number;
  earnedAt: IsoDate;
  expiresAt: IsoDate;
  /** Unit of the entry the points came from; null for MANUAL rows and entries without a unit. */
  entryUnitId: string | null;
}

/** Unit the points count for: the entry unit, else the stint covering `earnedAt` (inclusive), else null. */
export function attributeLedgerUnit(row: UnitLedgerRow, stints: readonly UnitStint[]): string | null {
  if (row.entryUnitId) return row.entryUnitId;
  const stint = stints.find((s) => s.fromDate <= row.earnedAt && (s.toDate === null || row.earnedAt <= s.toDate));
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
