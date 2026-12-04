import { describe, expect, it } from 'vitest';
import { layoutGroupPlaces } from './group-places-layout.js';
import { createRng } from './seeded-random.js';
import { DrawParamsError, type BracketPositionData } from './types.js';

const winner = (position: number, group: string): BracketPositionData => ({
  section: 1,
  position,
  source: 'GROUP_PLACE',
  sourceRef: { type: 'GROUP_PLACE', group, place: 1 },
});

describe('layoutGroupPlaces failure', () => {
  it('carries stable fields (sorted groups, counts) next to the English sentence', () => {
    // Three places for two groups need six slots; a bracket of 4 offers two besides the winners.
    const error = (() => {
      try {
        layoutGroupPlaces({
          size: 4,
          byeCount: 0,
          groupCodes: ['A', 'B'],
          advancePerGroup: 3,
          bestPlacedCount: 0,
          winnerPosition: new Map([['A', 1], ['B', 3]]),
          seedOrder: [1, 3],
          placed: new Map([[1, winner(1, 'A')], [3, winner(3, 'B')]]),
          section: 1,
          rng: createRng('details'),
        });
      } catch (e) {
        return e;
      }
      return null;
    })();
    expect(error).toBeInstanceOf(DrawParamsError);
    const failure = error as DrawParamsError;
    expect(failure.code).toBe('CANNOT_PLACE');
    expect(failure.details.advancePerGroup).toBe(3);
    expect(failure.details.bestPlacedCount).toBe(0);
    expect(failure.details.groups).toEqual([...(failure.details.groups ?? [])].sort());
    // The search failed before any group was named: the message points at the best-placed slots instead.
    expect(failure.details.groups).toEqual([]);
    expect(failure.message).toContain('the best-placed slots');
  });
});
