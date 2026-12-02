import { describe, expect, it } from 'vitest';
import { firstRoundPartner, groupLayoutIssues, halfOf, quarterOf, seedTierPositions } from './bracket-regions.js';
import { placeGroupsInKnockout } from './group-to-knockout-placement.js';
import { seedPositions } from './seed-positions.js';
import { createRng } from './seeded-random.js';
import type { BracketPositionData } from './types.js';

const slot = (position: number, group: string, place: number): BracketPositionData => ({
  section: 1,
  position,
  source: 'GROUP_PLACE',
  sourceRef: { type: 'GROUP_PLACE', group, place },
});

describe('halfOf / quarterOf', () => {
  it.each([
    [2, [1, 2], [1, 2]],
    [4, [1, 1, 2, 2], [1, 2, 3, 4]],
    [8, [1, 1, 1, 1, 2, 2, 2, 2], [1, 1, 2, 2, 3, 3, 4, 4]],
    [16, [1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2], [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4]],
  ] as const)('size %i', (size, halves, quarters) => {
    for (let position = 1; position <= size; position++) {
      expect(halfOf(position, size)).toBe(halves[position - 1]);
      expect(quarterOf(position, size)).toBe(quarters[position - 1]);
    }
  });

  it('pairs first-round slots', () => {
    expect([1, 2, 3, 4, 15, 16].map(firstRoundPartner)).toEqual([2, 1, 4, 3, 16, 15]);
  });
});

describe('seedTierPositions', () => {
  it('lists the tiers', () => {
    expect(seedTierPositions(16, 1)).toEqual([1]);
    expect(seedTierPositions(16, 2)).toEqual([16]);
    expect(seedTierPositions(16, 3)).toEqual([8, 9]);
    expect(seedTierPositions(16, 4)).toEqual([8, 9]);
    expect(seedTierPositions(16, 7)).toEqual([4, 5, 12, 13]);
    expect(seedTierPositions(32, 9)).toEqual([4, 5, 12, 13, 20, 21, 28, 29]);
  });

  it('agrees with seedPositions for 200 seeded runs', () => {
    for (let i = 0; i < 200; i++) {
      const size = [4, 8, 16, 32, 64][i % 5] as number;
      const count = 2 + (i % (size - 1));
      const map = seedPositions(size, count, createRng(`tier-${i}`));
      for (const [seed, position] of map) expect(seedTierPositions(size, seed)).toContain(position);
    }
  });

  it('rejects seeds outside the bracket', () => {
    expect(() => seedTierPositions(8, 0)).toThrow();
    expect(() => seedTierPositions(8, 9)).toThrow();
  });
});

describe('groupLayoutIssues', () => {
  const zero = { seeding: 0, halves: 0, firstRound: 0, quarters: 0 };

  it('is clean for every layout placeGroupsInKnockout produces', () => {
    for (let advance = 1; advance <= 2; advance++) {
      for (let groups = 1; groups <= 8; groups++) {
        if (groups * advance < 2) continue;
        const codes = 'ABCDEFGH'.slice(0, groups).split('');
        for (let run = 0; run < 10; run++) {
          const draw = placeGroupsInKnockout({ groupCodes: codes, advancePerGroup: advance, rng: createRng(`g${groups}-${advance}-${run}`) });
          expect({ groups, advance, size: draw.size, issues: groupLayoutIssues(draw.positions, draw.size, codes) }).toEqual({ groups, advance, size: draw.size, issues: zero });
        }
      }
    }
  });

  it('counts a winner and runner-up in one half', () => {
    const positions = [slot(1, 'A', 1), slot(4, 'A', 2), slot(8, 'B', 1), slot(2, 'B', 2)];
    expect(groupLayoutIssues(positions, 8, ['A', 'B'])).toEqual({ ...zero, halves: 1 });
  });

  it('counts a same-group first-round pair and a winner off its seed tier', () => {
    const pair = [slot(1, 'A', 1), slot(2, 'A', 3)];
    expect(groupLayoutIssues(pair, 8, ['A', 'B']).firstRound).toBe(1);
    expect(groupLayoutIssues([slot(3, 'A', 1)], 8, ['A']).seeding).toBe(1);
  });

  it('exempts a one-group draw from the first-round rule', () => {
    const together = [slot(1, 'A', 1), slot(2, 'A', 2)];
    expect(groupLayoutIssues(together, 2, ['A']).firstRound).toBe(0);
    expect(groupLayoutIssues(together, 4, ['A']).firstRound).toBe(0);
    expect(groupLayoutIssues(together, 4, ['A', 'B']).firstRound).toBe(1);
  });

  it('counts two slots of one group in a quarter, and resolves best-placed slots through bestGroups', () => {
    const small = [slot(1, 'A', 1), slot(3, 'A', 2)];
    expect(groupLayoutIssues(small, 4, ['A']).quarters).toBe(0);
    const best: BracketPositionData = { section: 1, position: 2, source: 'BEST_PLACED', sourceRef: { type: 'BEST_PLACED', place: 3, index: 1 } };
    const crowded = [slot(1, 'A', 1), slot(8, 'B', 1), best];
    expect(groupLayoutIssues(crowded, 8, ['A', 'B'], new Map([[2, 'A']])).quarters).toBe(1);
  });
});
