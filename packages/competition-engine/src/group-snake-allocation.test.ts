import { describe, expect, it } from 'vitest';
import { allocateGroups, groupPinWarnings, groupSizes, type GroupAllocation } from './group-allocation.js';
import { createRng } from './seeded-random.js';
import { DrawParamsError, type DrawEntry, type GroupPin } from './types.js';

const seeded = (n: number, seeds: number[] = []): DrawEntry[] =>
  Array.from({ length: n }, (_, i) => ({ id: `e${i + 1}`, ...(seeds[i] !== undefined && { seed: seeds[i] }) }));
const groupOf = (groups: GroupAllocation[], id: string): string => groups.find((g) => g.members.some((m) => m.entryId === id))?.code as string;
const run = (entries: DrawEntry[], groupCount: number, seed = 's1', separateByUnit = false) =>
  allocateGroups({ entries, groupCount, rng: createRng(seed), mode: 'SNAKE', separateByUnit });

describe('allocateGroups SNAKE', () => {
  const sixteen = seeded(16, Array.from({ length: 16 }, (_, i) => i + 1));

  it('G=4, 16 seeds: 1 to A, 2 to B, {3,4} to {C,D}, ranks 5-8 one per group, 9-16 two per group', () => {
    for (let s = 0; s < 30; s++) {
      const groups = run(sixteen, 4, `seed-${s}`);
      expect(groupOf(groups, 'e1')).toBe('A');
      expect(groupOf(groups, 'e2')).toBe('B');
      expect([groupOf(groups, 'e3'), groupOf(groups, 'e4')].sort()).toEqual(['C', 'D']);
      expect(['e5', 'e6', 'e7', 'e8'].map((id) => groupOf(groups, id)).sort()).toEqual(['A', 'B', 'C', 'D']);
      expect(['e9', 'e10', 'e11', 'e12', 'e13', 'e14', 'e15', 'e16'].map((id) => groupOf(groups, id)).sort()).toEqual(['A', 'A', 'B', 'B', 'C', 'C', 'D', 'D']);
      expect(groups.every((g) => g.members.length === 4)).toBe(true);
    }
  });

  it('lottery inside a tier varies across seeds but is fixed per seed', () => {
    const tier = (seed: string) => {
      const groups = run(sixteen, 4, seed);
      return ['e5', 'e6', 'e7', 'e8'].map((id) => groupOf(groups, id)).join('');
    };
    const outcomes = new Set(Array.from({ length: 40 }, (_, s) => tier(`v${s}`)));
    expect(outcomes.size).toBeGreaterThan(3);
    expect(tier('same')).toBe(tier('same'));
  });

  it('top seed takes slot 1 of its group and slots are 1..size', () => {
    const groups = run(sixteen, 4);
    expect(groups[0]?.members[0]).toEqual({ entryId: 'e1', slot: 1 });
    for (const g of groups) expect(g.members.map((m) => m.slot)).toEqual([1, 2, 3, 4]);
  });

  it('G=6, n=23: group sizes equal splitEvenly and every entry is placed once', () => {
    const groups = run(seeded(23, [1, 2, 3, 4, 5, 6, 7, 8]), 6);
    expect(groups.map((g) => g.members.length)).toEqual(groupSizes(23, 6));
    expect(new Set(groups.flatMap((g) => g.members.map((m) => m.entryId))).size).toBe(23);
  });

  it('a partial last row skips groups that are already full', () => {
    // 13 entries in 3 groups: sizes 5,4,4; the last snake row only has group A left.
    const groups = run(seeded(13, Array.from({ length: 13 }, (_, i) => i + 1)), 3);
    expect(groups.map((g) => g.members.length)).toEqual([5, 4, 4]);
    expect(groupOf(groups, 'e13')).toBe('A');
  });

  it('seed gaps (1,2,5,9) are tiered by rank, not by seed value', () => {
    const groups = run(seeded(16, [1, 2, 5, 9]), 4);
    expect(groupOf(groups, 'e1')).toBe('A');
    expect(groupOf(groups, 'e2')).toBe('B');
    // ranks 3 and 4 (seed numbers 5 and 9) form the {3,4} tier: one in C, one in D
    expect([groupOf(groups, 'e3'), groupOf(groups, 'e4')].sort()).toEqual(['C', 'D']);
  });

  it('unseeded entries fill the remaining capacity without exceeding group sizes', () => {
    for (let s = 0; s < 20; s++) {
      const groups = run(seeded(19, [1, 2, 3]), 5, `u${s}`);
      expect(groups.map((g) => g.members.length)).toEqual(groupSizes(19, 5));
    }
  });

  it('one seed per group per snake row: a tier never spans two rows (G 2-8, every seed placed)', () => {
    for (let groupCount = 2; groupCount <= 8; groupCount++) {
      const n = groupCount * 4;
      const entries = seeded(n, Array.from({ length: n }, (_, i) => i + 1));
      for (let s = 0; s < 40; s++) {
        const groups = run(entries, groupCount, `row${groupCount}-${s}`);
        for (let row = 0; row < 4; row++) {
          const ids = Array.from({ length: groupCount }, (_, i) => `e${row * groupCount + i + 1}`);
          expect(new Set(ids.map((id) => groupOf(groups, id))).size).toBe(groupCount);
        }
      }
    }
  });

  it('G=6: seeds 5 and 6 never share a group, nor do 7 and 8', () => {
    for (let s = 0; s < 100; s++) {
      const groups = run(seeded(24, Array.from({ length: 12 }, (_, i) => i + 1)), 6, `g6-${s}`);
      expect(groupOf(groups, 'e5')).not.toBe(groupOf(groups, 'e6'));
      expect(groupOf(groups, 'e7')).not.toBe(groupOf(groups, 'e8'));
    }
  });
});

describe('allocateGroups SNAKE with group pins', () => {
  const pinned = (entries: DrawEntry[], groupCount: number, pins: GroupPin[], seed: string, separateByUnit = false) =>
    allocateGroups({ entries, groupCount, rng: createRng(seed), mode: 'SNAKE', separateByUnit, pins });

  it('a pin inside the tier takes that group; the tier partner gets the other one; no warning', () => {
    const entries = seeded(16, [1, 2, 3, 4]);
    for (let s = 0; s < 20; s++) {
      const groups = pinned(entries, 4, [{ entryId: 'e3', group: 'D' }], `in-${s}`);
      expect([groupOf(groups, 'e1'), groupOf(groups, 'e2'), groupOf(groups, 'e3'), groupOf(groups, 'e4')]).toEqual(['A', 'B', 'D', 'C']);
      expect(groups.map((g) => g.members.length)).toEqual(groupSizes(16, 4));
    }
    expect(groupPinWarnings({ entries, groupCount: 4, pins: [{ entryId: 'e3', group: 'D' }] })).toEqual([]);
  });

  it('a pin outside the tier is honoured, drops the seed own target and warns PIN_OUTSIDE_TIER', () => {
    const entries = seeded(16, [1, 2, 3, 4]);
    for (let s = 0; s < 20; s++) {
      const groups = pinned(entries, 4, [{ entryId: 'e3', group: 'A' }], `out-${s}`, s % 2 === 0);
      expect(groupOf(groups, 'e3')).toBe('A');
      expect(groupOf(groups, 'e4')).toBe('D');
      expect(groups.map((g) => g.members.length)).toEqual(groupSizes(16, 4));
      expect(new Set(groups.flatMap((g) => g.members.map((m) => m.entryId))).size).toBe(16);
    }
    expect(groupPinWarnings({ entries, groupCount: 4, pins: [{ entryId: 'e3', group: 'A' }] })).toEqual(['PIN_OUTSIDE_TIER']);
  });

  it('two pins of one tier into one group of that tier are honoured and warn PIN_OUTSIDE_TIER', () => {
    const entries = seeded(16, [1, 2, 3, 4]);
    const pins = [{ entryId: 'e3', group: 'C' }, { entryId: 'e4', group: 'C' }];
    const groups = pinned(entries, 4, pins, 'twice');
    expect([groupOf(groups, 'e3'), groupOf(groups, 'e4')]).toEqual(['C', 'C']);
    expect(groups.map((g) => g.members.length)).toEqual(groupSizes(16, 4));
    expect(groupPinWarnings({ entries, groupCount: 4, pins })).toEqual(['PIN_OUTSIDE_TIER']);
    expect(groupPinWarnings({ entries, groupCount: 4, pins: [pins[0]!] })).toEqual([]);
  });

  it('refuses a group that would hold more seeds than places with INVALID_PIN and the pinned entry', () => {
    const entries = seeded(12, Array.from({ length: 12 }, (_, i) => i + 1));
    const pins = [{ entryId: 'e3', group: 'A' }];
    for (const call of [() => pinned(entries, 4, pins, 'x'), () => groupPinWarnings({ entries, groupCount: 4, pins })]) {
      try {
        call();
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(DrawParamsError);
        expect(error).toMatchObject({ code: 'INVALID_PIN', details: { pinEntryIds: ['e3'] } });
      }
    }
  });

  it('refuses pins of unseeded entries, unknown groups and pins without the snake', () => {
    const entries = seeded(12, [1, 2, 3]);
    expect(() => pinned(entries, 3, [{ entryId: 'e9', group: 'A' }], 'u')).toThrow(DrawParamsError);
    expect(() => pinned(entries, 3, [{ entryId: 'e3', group: 'Z' }], 'u')).toThrow(DrawParamsError);
    expect(() => allocateGroups({ entries, groupCount: 3, rng: createRng('u'), pins: [{ entryId: 'e3', group: 'A' }] })).toThrow(DrawParamsError);
  });
});
