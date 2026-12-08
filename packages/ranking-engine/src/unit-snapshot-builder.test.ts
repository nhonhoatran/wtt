import { describe, expect, it } from 'vitest';
import { buildUnitSnapshotRows, type BuildUnitSnapshotInput } from './unit-snapshot-builder.js';
import type { UnitInfo, UnitLedgerRow, UnitStint } from './unit-table.js';

const unit = (id: string, name: string, kind = 'CLUB'): UnitInfo => ({ id, code: id.toUpperCase(), name, nameEn: null, kind });
const units = new Map([unit('a', 'An'), unit('b', 'Binh'), unit('c', 'Cuong', 'PROVINCE')].map((u) => [u.id, u]));
const led = (id: string, playerId: string, points: number, entryUnitId: string | null, over: Partial<UnitLedgerRow> = {}): UnitLedgerRow => ({
  id,
  playerId,
  points,
  earnedAt: '2026-05-01',
  expiresAt: '2027-05-01',
  entryUnitId,
  ...over,
});

function build(over: Partial<BuildUnitSnapshotInput>) {
  return buildUnitSnapshotRows({
    ledger: [],
    asOf: '2026-06-01',
    stints: new Map(),
    units,
    rule: { aggregation: 'ALL', topN: null, kind: null },
    previousRanks: new Map(),
    ...over,
  });
}

describe('buildUnitSnapshotRows', () => {
  it('sums all players with ALL', () => {
    const { rows } = build({ ledger: [led('1', 'p1', 100, 'a'), led('2', 'p2', 50, 'a'), led('3', 'p3', 30, 'b')] });
    expect(rows.map((r) => [r.unitId, r.rank, r.points, r.playersCounted])).toEqual([['a', 1, 150, 2], ['b', 2, 30, 1]]);
  });

  it('TOP_N counts the best N players and flags the rest', () => {
    const { rows } = build({
      ledger: [led('1', 'p1', 100, 'a'), led('2', 'p2', 50, 'a'), led('3', 'p3', 10, 'a')],
      rule: { aggregation: 'TOP_N', topN: 2, kind: null },
    });
    expect(rows[0]!.points).toBe(150);
    expect(rows[0]!.playersCounted).toBe(2);
    expect(rows[0]!.contributors.map((c) => [c.playerId, c.counted])).toEqual([['p1', true], ['p2', true], ['p3', false]]);
  });

  it('ranks ties 1,2,2,4 and orders equal totals by fewer players then name', () => {
    const extra = new Map(units).set('d', unit('d', 'Dung')).set('e', unit('e', 'Ba'));
    const { rows } = build({
      units: extra,
      ledger: [led('1', 'p1', 100, 'a'), led('2', 'p2', 50, 'b'), led('3', 'p3', 20, 'd'), led('4', 'p4', 20, 'd'), led('5', 'p5', 50, 'e')],
    });
    expect(rows.map((r) => [r.unitId, r.rank])).toEqual([['a', 1], ['e', 2], ['b', 2], ['d', 4]]);
  });

  it('splits a player across units when a transfer falls inside the validity window', () => {
    const stints = new Map<string, UnitStint[]>([['p1', [{ unitId: 'a', fromDate: '2025-01-01', toDate: '2026-03-01' }, { unitId: 'b', fromDate: '2026-03-02', toDate: null }]]]);
    const { rows } = build({ stints, ledger: [led('1', 'p1', 40, null, { earnedAt: '2026-02-01' }), led('2', 'p1', 60, null, { earnedAt: '2026-04-01' })] });
    expect(rows.map((r) => [r.unitId, r.points])).toEqual([['b', 60], ['a', 40]]);
  });

  it('ignores expired and future rows', () => {
    const { rows, unattributed } = build({
      ledger: [led('1', 'p1', 10, 'a', { expiresAt: '2026-06-01' }), led('2', 'p2', 10, 'a', { earnedAt: '2026-06-02' }), led('3', 'p3', 5, 'a')],
    });
    expect(rows[0]!.points).toBe(5);
    expect(unattributed).toBe(0);
  });

  it('counts unattributed, unknown unit and kind mismatch', () => {
    const { rows, unattributed } = build({
      ledger: [led('1', 'p1', 10, null), led('2', 'p2', 10, 'zzz'), led('3', 'p3', 10, 'c'), led('4', 'p4', 10, 'a')],
      rule: { aggregation: 'ALL', topN: null, kind: 'CLUB' },
    });
    expect(rows.map((r) => r.unitId)).toEqual(['a']);
    expect(unattributed).toBe(3);
  });

  it('computes previousRank and movement', () => {
    const { rows } = build({
      ledger: [led('1', 'p1', 100, 'a'), led('2', 'p2', 50, 'b')],
      previousRanks: new Map([['a', 3], ['b', 1]]),
    });
    expect(rows.map((r) => [r.unitId, r.previousRank, r.movement])).toEqual([['a', 3, 2], ['b', 1, -1]]);
  });

  it('returns nothing for an empty ledger', () => {
    expect(build({})).toEqual({ rows: [], unattributed: 0 });
  });

  it('keeps a unit whose counted rows are all zero points', () => {
    const { rows } = build({ ledger: [led('1', 'p1', 0, 'a')] });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.points).toBe(0);
  });
});
