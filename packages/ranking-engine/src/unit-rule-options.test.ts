import { describe, expect, it } from 'vitest';
import { buildUnitSnapshotRows, type BuildUnitSnapshotInput } from './unit-snapshot-builder.js';
import type { UnitInfo, UnitLedgerRow, UnitStint } from './unit-table.js';

const unit = (id: string, name: string, kind = 'CLUB', isActive = true): UnitInfo => ({ id, code: id.toUpperCase(), name, nameEn: null, kind, isActive });
const units = new Map([unit('a', 'An'), unit('b', 'Binh'), unit('prov', 'Tinh', 'PROVINCE'), unit('hid', 'An hien', 'CLUB', false)].map((u) => [u.id, u]));
const led = (id: string, playerId: string, points: number, entryUnitId: string | null, over: Partial<UnitLedgerRow> = {}): UnitLedgerRow => ({
  id,
  playerId,
  points,
  earnedAt: '2026-05-01',
  expiresAt: '2027-05-01',
  entryUnitId,
  entryId: null,
  ...over,
});
const build = (over: Partial<BuildUnitSnapshotInput>) =>
  buildUnitSnapshotRows({ ledger: [], asOf: '2026-06-01', stints: new Map(), units, rule: { aggregation: 'ALL', topN: null, kind: null }, previousRanks: new Map(), ...over });

describe('unit rule: pairCounting', () => {
  const pair = [led('1', 'p1', 100, 'a', { entryId: 'e1' }), led('2', 'p2', 60, 'a', { entryId: 'e1' }), led('3', 'p3', 10, 'a', { entryId: 'e2' })];

  it('PER_PLAYER (default and explicit) counts both partners', () => {
    for (const rule of [{ aggregation: 'ALL' as const, topN: null, kind: null }, { aggregation: 'ALL' as const, topN: null, kind: null, pairCounting: 'PER_PLAYER' as const }]) {
      expect(build({ ledger: pair, rule }).rows[0]!.points).toBe(170);
    }
  });

  it('ONCE_PER_UNIT counts the higher partner only and lists the other as not counted', () => {
    const { rows } = build({ ledger: pair, rule: { aggregation: 'ALL', topN: null, kind: null, pairCounting: 'ONCE_PER_UNIT' } });
    expect(rows[0]!.points).toBe(110);
    expect(rows[0]!.playersCounted).toBe(2);
    expect(rows[0]!.contributors.map((c) => [c.playerId, c.points, c.counted])).toEqual([['p1', 100, true], ['p2', 60, false], ['p3', 10, true]]);
  });

  it('equal points: first by name wins', () => {
    const ledger = [led('1', 'p1', 50, 'a', { entryId: 'e1' }), led('2', 'p2', 50, 'a', { entryId: 'e1' })];
    const rule = { aggregation: 'ALL' as const, topN: null, kind: null, pairCounting: 'ONCE_PER_UNIT' as const };
    const names = new Map([['p1', 'Zed'], ['p2', 'Ann']]);
    const { rows } = build({ ledger, rule, playerNames: names });
    expect(rows[0]!.contributors.filter((c) => c.counted).map((c) => c.playerId)).toEqual(['p2']);
  });

  it('equal points: Vietnamese alphabetical order of the full name decides', () => {
    const ledger = [led('1', 'p1', 50, 'a', { entryId: 'e1' }), led('2', 'p2', 50, 'a', { entryId: 'e1' })];
    const rule = { aggregation: 'ALL' as const, topN: null, kind: null, pairCounting: 'ONCE_PER_UNIT' as const };
    // vi collation puts Đ and Ă after the whole D and A runs, so Dz < Đa and Az < Ăn (default localeCompare disagrees).
    const dz = build({ ledger, rule, playerNames: new Map([['p1', 'Đa'], ['p2', 'Dz']]) });
    expect(dz.rows[0]!.contributors.find((c) => c.counted)!.playerId).toBe('p2');
    const an = build({ ledger, rule, playerNames: new Map([['p1', 'Ăn'], ['p2', 'Az']]) });
    expect(an.rows[0]!.contributors.find((c) => c.counted)!.playerId).toBe('p2');
  });

  it('on equal points the counted player is listed above the not-counted one', () => {
    const ledger = [led('1', 'p1', 50, 'a', { entryId: 'e1' }), led('2', 'p2', 50, 'a', { entryId: 'e1' })];
    const { rows } = build({ ledger, rule: { aggregation: 'ALL', topN: null, kind: null, pairCounting: 'ONCE_PER_UNIT' }, playerNames: new Map([['p1', 'Zed'], ['p2', 'Ann']]) });
    expect(rows[0]!.contributors.map((c) => [c.playerId, c.counted])).toEqual([['p2', true], ['p1', false]]);
  });

  it('pair split across two units counts for each unit; singles and manual rows are untouched', () => {
    const ledger = [led('1', 'p1', 40, 'a', { entryId: 'e1' }), led('2', 'p2', 30, 'b', { entryId: 'e1' }), led('3', 'p3', 5, 'a')];
    const { rows } = build({ ledger, rule: { aggregation: 'ALL', topN: null, kind: null, pairCounting: 'ONCE_PER_UNIT' } });
    expect(rows.map((r) => [r.unitId, r.points])).toEqual([['a', 45], ['b', 30]]);
  });

  it('under TOP_N the skipped partner takes no slot', () => {
    const ledger = [led('1', 'p1', 100, 'a', { entryId: 'e1' }), led('2', 'p2', 90, 'a', { entryId: 'e1' }), led('3', 'p3', 20, 'a')];
    const { rows } = build({ ledger, rule: { aggregation: 'TOP_N', topN: 2, kind: null, pairCounting: 'ONCE_PER_UNIT' } });
    expect(rows[0]!.points).toBe(120);
    expect(rows[0]!.contributors.map((c) => c.counted)).toEqual([true, false, true]);
  });

  it('a partner with other counted entries keeps those points', () => {
    const ledger = [led('1', 'p1', 100, 'a', { entryId: 'e1' }), led('2', 'p2', 60, 'a', { entryId: 'e1' }), led('3', 'p2', 25, 'a', { entryId: 'e2' })];
    const { rows } = build({ ledger, rule: { aggregation: 'ALL', topN: null, kind: null, pairCounting: 'ONCE_PER_UNIT' } });
    expect(rows[0]!.points).toBe(125);
    expect(rows[0]!.contributors.find((c) => c.playerId === 'p2')).toMatchObject({ points: 25, results: 1, counted: true });
  });
});

describe('unit rule: kindFallback', () => {
  const stints = new Map<string, UnitStint[]>([['p1', [{ unitId: 'prov', fromDate: '2025-01-01', toDate: null }, { unitId: 'a', fromDate: '2025-01-01', toDate: null }]]]);
  const ledger = [led('1', 'p1', 40, 'b')];

  it('off (default): entry unit of another kind is unattributed', () => {
    const r = build({ ledger, stints, rule: { aggregation: 'ALL', topN: null, kind: 'PROVINCE' } });
    expect(r.rows).toEqual([]);
    expect(r.unattributed).toBe(1);
  });

  it('on: the stint unit of the filtered kind at the points date is used', () => {
    const r = build({ ledger, stints, rule: { aggregation: 'ALL', topN: null, kind: 'PROVINCE', kindFallback: true } });
    expect(r.rows.map((x) => [x.unitId, x.points])).toEqual([['prov', 40]]);
    expect(r.unattributed).toBe(0);
  });

  it('on: no stint of that kind at that date stays unattributed', () => {
    const late = new Map<string, UnitStint[]>([['p1', [{ unitId: 'prov', fromDate: '2026-05-02', toDate: null }]]]);
    const r = build({ ledger, stints: late, rule: { aggregation: 'ALL', topN: null, kind: 'PROVINCE', kindFallback: true } });
    expect(r.unattributed).toBe(1);
  });

  it('on: a hidden entry unit of the right kind stays unattributed when hidden units are off', () => {
    const hiddenClub = new Map(units).set('hx', unit('hx', 'Hidden club', 'CLUB', false));
    const st = new Map<string, UnitStint[]>([['p1', [{ unitId: 'a', fromDate: '2025-01-01', toDate: null }]]]);
    const r = build({ units: hiddenClub, stints: st, ledger: [led('1', 'p1', 40, 'hx')], rule: { aggregation: 'ALL', topN: null, kind: 'CLUB', kindFallback: true, includeHidden: false } });
    expect(r.rows).toEqual([]);
    expect(r.unattributed).toBe(1);
  });

  it('on without a kind filter changes nothing', () => {
    const r = build({ ledger, stints, rule: { aggregation: 'ALL', topN: null, kind: null, kindFallback: true } });
    expect(r.rows.map((x) => x.unitId)).toEqual(['b']);
  });
});

describe('unit rule: includeHidden', () => {
  const ledger = [led('1', 'p1', 40, 'hid'), led('2', 'p2', 10, 'a')];

  it('true or omitted ranks hidden units', () => {
    expect(build({ ledger }).rows.map((r) => r.unitId)).toEqual(['hid', 'a']);
    expect(build({ ledger, rule: { aggregation: 'ALL', topN: null, kind: null, includeHidden: true } }).rows).toHaveLength(2);
  });

  it('false leaves hidden units out and counts them unattributed', () => {
    const r = build({ ledger, rule: { aggregation: 'ALL', topN: null, kind: null, includeHidden: false } });
    expect(r.rows.map((x) => x.unitId)).toEqual(['a']);
    expect(r.unattributed).toBe(1);
  });
});
