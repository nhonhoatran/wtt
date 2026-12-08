import { competitionRank } from './competition-rank.js';
import { attributeLedgerUnit, type UnitAggregation, type UnitContributor, type UnitInfo, type UnitLedgerRow, type UnitSnapshotRowDraft, type UnitStint } from './unit-table.js';
import type { IsoDate } from './types.js';

export interface BuildUnitSnapshotInput {
  ledger: UnitLedgerRow[];
  asOf: IsoDate;
  /** playerId -> stints, oldest first. */
  stints: ReadonlyMap<string, UnitStint[]>;
  units: ReadonlyMap<string, UnitInfo>;
  rule: { aggregation: UnitAggregation; topN: number | null; kind: string | null };
  /** unitId -> rank in the latest published snapshot of the same list. */
  previousRanks: ReadonlyMap<string, number>;
}

export interface BuildUnitSnapshotResult {
  rows: UnitSnapshotRowDraft[];
  /** Valid ledger rows left out: no unit, unknown unit or unit kind filtered out. */
  unattributed: number;
}

/** Same validity window as the player table (`earnedAt <= asOf < expiresAt`). */
export function buildUnitSnapshotRows(input: BuildUnitSnapshotInput): BuildUnitSnapshotResult {
  const { rule } = input;
  // unitId -> playerId -> contribution
  const byUnit = new Map<string, Map<string, { points: number; results: number }>>();
  let unattributed = 0;

  for (const row of input.ledger) {
    if (row.earnedAt > input.asOf || row.expiresAt <= input.asOf) continue;
    const unitId = attributeLedgerUnit(row, input.stints.get(row.playerId) ?? []);
    const unit = unitId ? input.units.get(unitId) : undefined;
    if (!unitId || !unit || (rule.kind !== null && unit.kind !== rule.kind)) {
      unattributed += 1;
      continue;
    }
    let players = byUnit.get(unitId);
    if (!players) byUnit.set(unitId, (players = new Map()));
    const entry = players.get(row.playerId);
    if (entry) {
      entry.points += row.points;
      entry.results += 1;
    } else players.set(row.playerId, { points: row.points, results: 1 });
  }

  const limit = rule.aggregation === 'TOP_N' && rule.topN !== null ? rule.topN : Number.POSITIVE_INFINITY;
  const built = [...byUnit].map(([unitId, players]) => {
    const contributors: UnitContributor[] = [...players]
      .map(([playerId, c]) => ({ playerId, points: c.points, results: c.results, counted: false }))
      .sort((a, b) => b.points - a.points || (a.playerId < b.playerId ? -1 : 1));
    contributors.forEach((c, index) => {
      c.counted = index < limit;
    });
    const counted = contributors.filter((c) => c.counted);
    return { unitId, contributors, total: counted.reduce((sum, c) => sum + c.points, 0), counted: counted.length };
  });

  // competitionRank is player-shaped: unit id stands in for playerId, unit name for fullName (tie display order).
  const ranked = competitionRank(
    built.map((b) => ({ playerId: b.unitId, total: b.total, counted: b.counted, fullName: input.units.get(b.unitId)!.name })),
  );
  const byId = new Map(built.map((b) => [b.unitId, b]));
  const rows = ranked.map((r): UnitSnapshotRowDraft => {
    const unit = input.units.get(r.playerId)!;
    const previousRank = input.previousRanks.get(r.playerId) ?? null;
    return {
      unitId: unit.id,
      unitCode: unit.code,
      unitName: unit.name,
      unitNameEn: unit.nameEn,
      unitKind: unit.kind,
      rank: r.rank,
      previousRank,
      movement: previousRank === null ? null : previousRank - r.rank,
      points: r.total,
      playersCounted: r.counted,
      contributors: byId.get(r.playerId)!.contributors,
    };
  });
  return { rows, unattributed };
}
