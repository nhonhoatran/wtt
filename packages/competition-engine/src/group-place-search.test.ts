import { describe, expect, it } from 'vitest';
import { partnerPosition } from './bracket-size.js';
import { halfOf } from './bracket-regions.js';
import { groupCodes } from './group-allocation.js';
import { PLACE_SEARCH_NODE_CAP, searchGroupPlaces, type PlaceSearchInput } from './group-place-search.js';
import { seedPositions } from './seed-positions.js';
import { createRng } from './seeded-random.js';

function input(size: number, groups: number, advancePerGroup: number, byeFacing: readonly number[], extra: Partial<PlaceSearchInput> = {}): PlaceSearchInput {
  const rng = createRng('search');
  const codes = groupCodes(groups);
  const slots = seedPositions(size, groups, rng);
  const winnerPosition = new Map(codes.map((code, i) => [code, slots.get(i + 1) as number]));
  const byePositions = new Set(byeFacing.map((seed) => partnerPosition(slots.get(seed) as number)));
  return {
    size, groupCodes: codes, advancePerGroup, bestPlacedCount: 0, winnerPosition, byePositions,
    blocked: new Set([...winnerPosition.values(), ...byePositions]), quarterBudget: 0, winnerFirst: true, allowByeFacing: false,
    rng, budget: { nodes: PLACE_SEARCH_NODE_CAP }, ...extra,
  };
}

describe('searchGroupPlaces', () => {
  it('puts 2nd and 3rd opposite and 4th beside the winner, never two slots on one position', () => {
    const base = input(16, 4, 4, []);
    const result = searchGroupPlaces(base);
    expect(result).not.toBeNull();
    const used = new Set<number>(base.winnerPosition.values());
    for (const [key, position] of result?.groupSlots ?? []) {
      const [group, place] = key.split('|') as [string, string];
      const winnerHalf = halfOf(base.winnerPosition.get(group) as number, 16);
      expect(halfOf(position, 16) === winnerHalf).toBe(place === '4');
      expect(used.has(position)).toBe(false);
      used.add(position);
    }
    expect(used.size).toBe(16);
  });

  it('returns null when the hard rules cannot hold (2 groups x 3 places, both winners with a BYE: 2nd and 3rd must meet)', () => {
    expect(searchGroupPlaces(input(8, 2, 3, [1, 2]))).toBeNull();
    expect(searchGroupPlaces(input(8, 2, 3, [1, 2], { quarterBudget: 99 }))).toBeNull();
  });

  it('keeps 5 groups x 3 places strictly apart in 16 with the only BYE next to seed 1', () => {
    expect(searchGroupPlaces(input(16, 5, 3, [1]))).not.toBeNull();
  });

  it('stops at the node cap instead of searching on', () => {
    const budget = { nodes: 3 };
    expect(searchGroupPlaces(input(64, 16, 4, [], { budget }))).toBeNull();
    expect(budget.nodes).toBeLessThan(0);
  });

  it('is deterministic for one seed', () => {
    const run = () => searchGroupPlaces(input(32, 6, 3, [1, 2], { rng: createRng('same') }));
    expect([...(run()?.groupSlots ?? [])]).toEqual([...(run()?.groupSlots ?? [])]);
  });
});
