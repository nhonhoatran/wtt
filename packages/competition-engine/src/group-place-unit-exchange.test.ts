import { describe, expect, it } from 'vitest';
import { groupLayoutIssues, halfOf } from './bracket-regions.js';
import { groupCodes } from './group-allocation.js';
import { exchangeGroupPlacesForUnits, unitSwapDelta } from './group-place-unit-exchange.js';
import { placeGroupsInKnockout } from './group-to-knockout-placement.js';
import { fillGroupPlaces } from './fill-placeholder-positions.js';
import { BracketUnits, knockoutUnitCost } from './knockout-unit-separation.js';
import { createRng } from './seeded-random.js';
import type { BracketPositionData } from './types.js';

type Ref = { group: string; place: number };
const refOf = (p: BracketPositionData) => p.sourceRef as unknown as Ref | undefined;

/** A group-fed knockout plus who finished where; units are drawn from 3 so collisions are common. */
function scenario(groups: number, advance: number, key: string) {
  const codes = groupCodes(groups);
  const draw = placeGroupsInKnockout({ groupCodes: codes, advancePerGroup: advance, rng: createRng(key) });
  const rng = createRng(`units-${key}`);
  const entryByPlace = new Map<string, string>();
  const unitOf = new Map<string, string>();
  for (const code of codes) {
    for (let place = 1; place <= advance; place++) {
      const id = `${code}${place}`;
      entryByPlace.set(`${code}:${place}`, id);
      unitOf.set(id, `u${rng.int(3)}`);
    }
  }
  return { codes, draw, entryByPlace, unitOf: (id: string) => unitOf.get(id) ?? null };
}

describe('exchangeGroupPlacesForUnits', () => {
  it('only swaps same place in the same half, never place 1, never worsens the layout, and lowers the unit cost', () => {
    let exchanged = 0;
    for (const [groups, advance] of [[4, 2], [6, 2], [8, 2], [4, 3], [5, 3], [8, 3], [4, 4], [6, 4]] as const) {
      for (let s = 0; s < 15; s++) {
        const { codes, draw, entryByPlace, unitOf } = scenario(groups, advance, `${groups}-${advance}-${s}`);
        const input = { positions: draw.positions, size: draw.size, groupCodes: codes, entryByPlace, unitOf };
        const result = exchangeGroupPlacesForUnits(input);
        const cost = (positions: readonly BracketPositionData[]) => knockoutUnitCost(fillGroupPlaces(positions, entryByPlace), draw.size, unitOf).cost;

        const before = groupLayoutIssues(draw.positions, draw.size, codes);
        const after = groupLayoutIssues(result.positions, draw.size, codes);
        for (const key of ['seeding', 'halves', 'firstRound', 'quarters'] as const) expect(after[key]).toBeLessThanOrEqual(before[key]);
        draw.positions.forEach((p, i) => {
          const moved = result.positions[i] as BracketPositionData;
          if (refOf(p)?.place === 1 || !refOf(p)) expect(moved).toEqual(p);
          else expect(refOf(moved)?.place).toBe(refOf(p)?.place);
        });
        for (const { from, to } of result.exchanges) {
          expect(halfOf(from, draw.size)).toBe(halfOf(to, draw.size));
          expect(refOf(draw.positions[from - 1] as BracketPositionData)?.place).toBe(refOf(draw.positions[to - 1] as BracketPositionData)?.place);
        }
        // Replayed in order on a fresh ledger, each accepted swap lowers the cost and their deltas add up to the full change.
        const unitAt = new Map(draw.positions.map((p) => {
          const ref = refOf(p);
          const entryId = p.entryId ?? (ref ? entryByPlace.get(`${ref.group}:${ref.place}`) : undefined);
          return [p.position, entryId ? unitOf(entryId) : null] as [number, string | null];
        }));
        const ledger = new BracketUnits(draw.size, unitAt);
        let deltaSum = 0;
        for (const { from, to } of result.exchanges) {
          const [ua, ub] = [unitAt.get(from) ?? null, unitAt.get(to) ?? null];
          const delta = unitSwapDelta(ledger, from, ua, to, ub);
          expect(delta).toBeLessThan(0);
          deltaSum += delta;
          ledger.remove(from, ua);
          ledger.remove(to, ub);
          ledger.add(from, ub);
          ledger.add(to, ua);
          unitAt.set(from, ub);
          unitAt.set(to, ua);
        }
        expect(deltaSum).toBe(cost(result.positions) - cost(draw.positions));
        if (result.exchanges.length > 0) {
          exchanged++;
          expect(cost(result.positions)).toBeLessThan(cost(draw.positions));
        } else {
          expect(result.positions).toEqual(draw.positions);
        }
      }
    }
    expect(exchanged).toBeGreaterThan(10);
  });

  it('is a no-op once a group slot holds an entry', () => {
    const { codes, draw, entryByPlace, unitOf } = scenario(4, 2, 'filled');
    const filled = fillGroupPlaces(draw.positions, entryByPlace);
    const result = exchangeGroupPlacesForUnits({ positions: filled, size: draw.size, groupCodes: codes, entryByPlace, unitOf });
    expect(result).toEqual({ positions: filled, exchanges: [] });
  });

  it('stays under 300 ms at the largest shape, 26 groups x 4 places with 3 units', () => {
    const { codes, draw, entryByPlace, unitOf } = scenario(26, 4, 'perf');
    const started = performance.now();
    const result = exchangeGroupPlacesForUnits({ positions: draw.positions, size: draw.size, groupCodes: codes, entryByPlace, unitOf });
    expect(performance.now() - started).toBeLessThan(300);
    expect(result.exchanges.length).toBeGreaterThan(0);
  });

  it('moves a runner-up away from a same-unit winner in the first round', () => {
    // 4 groups x 2 places, size 8: winners on 1, 8, 4|5; runners-up opposite. Make every first-round pair one unit.
    const codes = groupCodes(4);
    const draw = placeGroupsInKnockout({ groupCodes: codes, advancePerGroup: 2, rng: createRng('fixed') });
    const entryByPlace = new Map(codes.flatMap((c) => [1, 2].map((place) => [`${c}:${place}`, `${c}${place}`] as [string, string])));
    const unitAt = new Map(draw.positions.map((p) => [`${refOf(p)?.group}${refOf(p)?.place}`, `m${Math.ceil(p.position / 2)}`]));
    const unitOf = (id: string) => unitAt.get(id) ?? null;
    const result = exchangeGroupPlacesForUnits({ positions: draw.positions, size: draw.size, groupCodes: codes, entryByPlace, unitOf });
    const cost = knockoutUnitCost(fillGroupPlaces(result.positions, entryByPlace), draw.size, unitOf);
    expect(result.exchanges.length).toBeGreaterThan(0);
    expect(cost.firstRoundPairs).toBeLessThan(4);
  });
});

describe('unitSwapDelta', () => {
  it('equals the change of the full knockoutUnitCost when two slots trade units, on random layouts', () => {
    const rng = createRng('swap-delta');
    let checked = 0;
    for (const size of [4, 8, 16, 32, 64, 128]) {
      for (let layoutIndex = 0; layoutIndex < 20; layoutIndex++) {
        // Some slots empty (BYE / no unit), the rest spread over 1 to 4 units.
        const unitCount = 1 + rng.int(4);
        const unitAt = new Map<number, string | null>();
        for (let position = 1; position <= size; position++) unitAt.set(position, rng.int(5) === 0 ? null : `u${rng.int(unitCount)}`);
        const layout = (units: ReadonlyMap<number, string | null>): BracketPositionData[] =>
          [...units].map(([position, unit]) => ({ position, source: 'ENTRY', entryId: unit ? `${unit}@${position}` : undefined }) as BracketPositionData);
        const unitOf = (entryId: string) => entryId.split('@')[0] ?? null;
        const ledger = new BracketUnits(size, unitAt);
        const before = knockoutUnitCost(layout(unitAt), size, unitOf).cost;
        for (let swap = 0; swap < 10; swap++) {
          const a = 1 + rng.int(size);
          const b = 1 + rng.int(size);
          if (a === b) continue;
          const swapped = new Map(unitAt);
          swapped.set(a, unitAt.get(b) ?? null);
          swapped.set(b, unitAt.get(a) ?? null);
          const after = knockoutUnitCost(layout(swapped), size, unitOf).cost;
          expect(unitSwapDelta(ledger, a, unitAt.get(a) ?? null, b, unitAt.get(b) ?? null)).toBe(after - before);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });
});