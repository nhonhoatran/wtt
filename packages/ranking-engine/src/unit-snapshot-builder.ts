import { competitionRank } from './competition-rank.js';
import { pairPartnerRowIds, type AttributedRow } from './unit-pair-counting.js';
import { attributeLedgerUnit, stintUnitAt, type UnitAggregation, type UnitContributor, type UnitInfo, type UnitLedgerRow, type UnitPairCounting, type UnitSnapshotRowDraft, type UnitStint } from './unit-table.js';
import type { IsoDate } from './types.js';

export interface BuildUnitSnapshotInput {
  ledger: UnitLedgerRow[];
  asOf: IsoDate;
  /** playerId -> stints, oldest first. */
  stints: ReadonlyMap<string, UnitStint[]>;
  units: ReadonlyMap<string, UnitInfo>;
  rule: UnitRule;
  /** playerId -> display name; only breaks ties between the two players of a pair (ONCE_PER_UNIT). */
  playerNames?: ReadonlyMap<string, string>;
  /** unitId -> rank in the latest published snapshot of the same list. */
  previousRanks: ReadonlyMap<string, number>;
}

/** Omitted options keep the original behavior: every player counts, no kind fallback, hidden units ranked. */
export interface UnitRule {
  aggregation: UnitAggregation;
  topN: number | null;
  kind: string | null;
  pairCounting?: UnitPairCounting;
  kindFallback?: boolean;
  includeHidden?: boolean;
}

interface Cell {
  points: number;
  results: number;
  skippedPoints: number;
  skippedResults: number;
}

export interface BuildUnitSnapshotResult {
  rows: UnitSnapshotRowDraft[];
  /** Valid ledger rows left out: no unit, unknown unit or unit kind filtered out. */
  unattributed: number;
}

/** Unit usable under the rule: known, of the filtered kind and (when hidden units are off) visible. */
function usableUnit(unit: UnitInfo | undefined, rule: UnitRule): unit is UnitInfo {
  if (!unit) return false;
  if (rule.kind !== null && unit.kind !== rule.kind) return false;
  return rule.includeHidden !== false || unit.isActive !== false;
}

/** Same validity window as the player table (`earnedAt <= asOf < expiresAt`). */
export function buildUnitSnapshotRows(input: BuildUnitSnapshotInput): BuildUnitSnapshotResult {
  const { rule } = input;
  let unattributed = 0;

  const attributed: AttributedRow[] = [];
  for (const row of input.ledger) {
    if (row.earnedAt > input.asOf || row.expiresAt <= input.asOf) continue;
    const stints = input.stints.get(row.playerId) ?? [];
    let unitId = attributeLedgerUnit(row, stints);
    const entryUnit = unitId ? input.units.get(unitId) : undefined;
    // Only an entry unit of another kind falls back; a hidden unit of the right kind stays unattributed.
    if (unitId && entryUnit && entryUnit.kind !== rule.kind && rule.kindFallback && rule.kind !== null && row.entryUnitId) {
      // Entry unit is another kind: use the player's stint of the filtered kind at the points date.
      const fallbackId = stintUnitAt(stints.filter((s) => input.units.get(s.unitId)?.kind === rule.kind), row.earnedAt);
      if (fallbackId) unitId = fallbackId;
    }
    if (!unitId || !usableUnit(input.units.get(unitId), rule)) {
      unattributed += 1;
      continue;
    }
    attributed.push({ row, unitId });
  }

  const skippedRows = rule.pairCounting === 'ONCE_PER_UNIT' ? pairPartnerRowIds(attributed, input.playerNames) : new Set<string>();
  // unitId -> playerId -> contribution
  const byUnit = new Map<string, Map<string, Cell>>();
  for (const { row, unitId } of attributed) {
    let players = byUnit.get(unitId);
    if (!players) byUnit.set(unitId, (players = new Map()));
    let cell = players.get(row.playerId);
    if (!cell) players.set(row.playerId, (cell = { points: 0, results: 0, skippedPoints: 0, skippedResults: 0 }));
    if (skippedRows.has(row.id)) {
      cell.skippedPoints += row.points;
      cell.skippedResults += 1;
    } else {
      cell.points += row.points;
      cell.results += 1;
    }
  }

  const limit = rule.aggregation === 'TOP_N' && rule.topN !== null ? rule.topN : Number.POSITIVE_INFINITY;
  const built = [...byUnit].map(([unitId, players]) => {
    // A player whose every row was the weaker half of a pair stays listed, but never counts ("Không tính").
    const contributors: UnitContributor[] = [...players]
      .map(([playerId, c]) => (c.results > 0
        ? { playerId, points: c.points, results: c.results, counted: false }
        : { playerId, points: c.skippedPoints, results: c.skippedResults, counted: false }))
      .sort((a, b) => b.points - a.points || (a.playerId < b.playerId ? -1 : 1));
    let eligible = 0;
    for (const c of contributors) {
      if (players.get(c.playerId)!.results === 0) continue;
      c.counted = eligible < limit;
      eligible += 1;
    }
    // Equal points: a counted player is listed above one marked "Không tính".
    contributors.sort((a, b) => b.points - a.points || Number(b.counted) - Number(a.counted));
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
