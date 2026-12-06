import { describe, expect, it } from 'vitest';
import { allocateGroups, groupSizes } from './group-allocation.js';
import { createRng } from './seeded-random.js';
import type { DrawEntry } from './types.js';
import { countUnitCollisions, unitCollisionFloor } from './unit-spread.js';

/** Deterministic pseudo-random unit layout for the sweep: unit sizes vary, some entries have no unit. */
function entriesFor(n: number, seed: string, seeds = 0): DrawEntry[] {
  const rng = createRng(`layout-${seed}`);
  const unitCount = 2 + rng.int(6);
  return Array.from({ length: n }, (_, i) => {
    const roll = rng.int(unitCount + 2);
    return { id: `e${i + 1}`, unitId: roll >= unitCount ? null : `u${roll}`, ...(i < seeds && { seed: i + 1 }) };
  });
}

const unitMap = (entries: readonly DrawEntry[]) => new Map(entries.map((e) => [e.id, e.unitId ?? null]));

describe('unitCollisionFloor / countUnitCollisions', () => {
  it('7 entries of one unit in 6 groups -> 1; units without entries or ids never count', () => {
    expect(unitCollisionFloor(['a', 'a', 'a', 'a', 'a', 'a', 'a', null, undefined], 6)).toBe(1);
    expect(unitCollisionFloor(['a', 'a', 'b'], 3)).toBe(0);
    expect(unitCollisionFloor([], 3)).toBe(0);
  });

  it('counts members beyond the first of a unit per group', () => {
    const groups = [
      { code: 'A', members: ['1', '2', '3', '4'].map((entryId, i) => ({ entryId, slot: i + 1 })) },
      { code: 'B', members: ['5', '6'].map((entryId, i) => ({ entryId, slot: i + 1 })) },
    ];
    const unit: Record<string, string | null> = { 1: 'x', 2: 'x', 3: 'x', 4: null, 5: 'x', 6: 'y' };
    expect(countUnitCollisions(groups, (id) => unit[id])).toBe(2);
  });
});

describe('allocateGroups separateByUnit (property sweep)', () => {
  it('unseeded SNAKE reaches the collision floor and keeps every unit evenly spread (300 seeds, G 2-8, n 3G-5G)', () => {
    for (let s = 0; s < 300; s++) {
      const groupCount = 2 + (s % 7);
      const n = groupCount * 3 + (s % (2 * groupCount + 1));
      const entries = entriesFor(n, `${s}`);
      const groups = allocateGroups({ entries, groupCount, rng: createRng(`a${s}`), mode: 'SNAKE', separateByUnit: true });
      const units = unitMap(entries);
      expect(groups.map((g) => g.members.length)).toEqual(groupSizes(n, groupCount));
      expect(countUnitCollisions(groups, (id) => units.get(id))).toBe(unitCollisionFloor([...units.values()], groupCount));
      const sizeOf = new Map<string, number>();
      for (const u of units.values()) if (u) sizeOf.set(u, (sizeOf.get(u) ?? 0) + 1);
      for (const group of groups) {
        const per = new Map<string, number>();
        for (const m of group.members) {
          const u = units.get(m.entryId);
          if (u) per.set(u, (per.get(u) ?? 0) + 1);
        }
        for (const [u, count] of per) expect(count).toBeLessThanOrEqual(Math.ceil((sizeOf.get(u) as number) / groupCount));
      }
    }
  });

  it('no improving pair swap is left between unseeded entries', () => {
    for (let s = 0; s < 60; s++) {
      const groupCount = 2 + (s % 5);
      const entries = entriesFor(groupCount * 4, `swap${s}`);
      const units = unitMap(entries);
      const groups = allocateGroups({ entries, groupCount, rng: createRng(`b${s}`), mode: 'SNAKE', separateByUnit: true });
      const base = countUnitCollisions(groups, (id) => units.get(id));
      const flat = groups.flatMap((g, gi) => g.members.map((m) => ({ gi, id: m.entryId })));
      for (const a of flat) {
        for (const b of flat) {
          if (a.gi >= b.gi) continue;
          const swapped = groups.map((g, gi) => ({
            ...g,
            members: g.members.map((m) => ({ ...m, entryId: m.entryId === a.id && gi === a.gi ? b.id : m.entryId === b.id && gi === b.gi ? a.id : m.entryId })),
          }));
          expect(countUnitCollisions(swapped, (id) => units.get(id))).toBeGreaterThanOrEqual(base);
        }
      }
    }
  });

  it('seeds stay on their tier targets and unseeded entries do not move them', () => {
    for (let s = 0; s < 100; s++) {
      const entries = entriesFor(24, `seeded${s}`, 8);
      const groups = allocateGroups({ entries, groupCount: 4, rng: createRng(`c${s}`), mode: 'SNAKE', separateByUnit: true });
      const codeOf = (id: string) => groups.find((g) => g.members.some((m) => m.entryId === id))?.code;
      expect(codeOf('e1')).toBe('A');
      expect(codeOf('e2')).toBe('B');
      expect(['e3', 'e4'].map(codeOf).sort()).toEqual(['C', 'D']);
      expect(['e5', 'e6', 'e7', 'e8'].map(codeOf).sort()).toEqual(['A', 'B', 'C', 'D']);
    }
  });

  it('POT_ORDER with separation keeps pot 1 on A..G and fills every group', () => {
    for (let s = 0; s < 100; s++) {
      const groupCount = 3 + (s % 4);
      const n = groupCount * 3 + (s % groupCount);
      const entries = entriesFor(n, `pot${s}`);
      const groups = allocateGroups({ entries, groupCount, rng: createRng(`d${s}`), separateByUnit: true });
      // as without separation, the partial last pot lands on random groups, so only the multiset of sizes is fixed
      expect(groups.map((g) => g.members.length).sort((a, b) => b - a)).toEqual(groupSizes(n, groupCount));
      groups.forEach((g, i) => expect(g.members[0]).toEqual({ entryId: entries[i]?.id, slot: 1 }));
    }
  });

  it('POT_ORDER with separation reaches the collision floor on small shapes, and on the 4 units x 3 entries shape (500 seeds)', () => {
    for (let s = 0; s < 500; s++) {
      const groupCount = 2 + (s % 4);
      const n = groupCount * 3 + (s % (groupCount + 1));
      const entries = entriesFor(n, `potfloor${s}`);
      const units = unitMap(entries);
      const groups = allocateGroups({ entries, groupCount, rng: createRng(`f${s}`), separateByUnit: true });
      expect(countUnitCollisions(groups, (id) => units.get(id))).toBe(unitCollisionFloor([...units.values()], groupCount));
    }
    const fixed: DrawEntry[] = Array.from({ length: 12 }, (_, i) => ({ id: `e${i + 1}`, unitId: `u${i % 4}`, ...(i < 3 && { seed: i + 1 }) }));
    const unitsFixed = unitMap(fixed);
    for (let s = 0; s < 500; s++) {
      const groups = allocateGroups({ entries: fixed, groupCount: 3, rng: createRng(`ms${s}`), separateByUnit: true });
      expect(countUnitCollisions(groups, (id) => unitsFixed.get(id))).toBe(0);
    }
  });

  it('a partial last pot lets the units choose the groups', () => {
    // 10 entries in 3 groups (4,3,3): pot 1 holds x in A; one more x sits in the last pot of one entry.
    const entries: DrawEntry[] = [{ id: 'x1', unitId: 'x' }, ...Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, unitId: null })), { id: 'x2', unitId: 'x' }];
    const units = unitMap(entries);
    for (let s = 0; s < 200; s++) {
      const groups = allocateGroups({ entries, groupCount: 3, rng: createRng(`part${s}`), separateByUnit: true });
      expect(countUnitCollisions(groups, (id) => units.get(id))).toBe(0);
    }
  });

  it('is deterministic for the same seed and handles entries without any unit', () => {
    const entries = entriesFor(20, 'det');
    const run = () => allocateGroups({ entries, groupCount: 4, rng: createRng('same'), mode: 'SNAKE', separateByUnit: true });
    expect(run()).toEqual(run());
    const noUnit = entries.map((e) => ({ ...e, unitId: null }));
    const groups = allocateGroups({ entries: noUnit, groupCount: 4, rng: createRng('x'), mode: 'SNAKE', separateByUnit: true });
    expect(countUnitCollisions(groups, () => null)).toBe(0);
  });

  it('520 entries in 26 groups finish well under 200 ms', () => {
    const entries = entriesFor(520, 'perf');
    const started = performance.now();
    allocateGroups({ entries, groupCount: 26, rng: createRng('perf'), mode: 'SNAKE', separateByUnit: true });
    expect(performance.now() - started).toBeLessThan(200);
  });
});
