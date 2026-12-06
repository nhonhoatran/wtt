import { createHash } from 'node:crypto';
import type { DrawEntry } from '@kamito/competition-engine';
import { describe, expect, it } from 'vitest';
import { planDraw } from './draw-planner.js';
import type { EffectiveParams } from './draw-params.service.js';

/** Group draw params as the params service builds them; the new group switches are left out on purpose. */
function groupParams(entryCount: number, groupCount: number): EffectiveParams {
  return {
    kind: 'GROUP',
    entryCount,
    seedCount: 0,
    qualifierCount: null,
    groupCount,
    groupSize: Math.ceil(entryCount / groupCount),
    advancePerGroup: 2,
    bestPlacedCount: 0,
    thirdPlaceMatch: false,
  } as EffectiveParams;
}

function entriesOf(n: number): DrawEntry[] {
  return Array.from({ length: n }, (_, i) => ({ id: `e${String(i + 1).padStart(2, '0')}`, seed: i < 4 ? i + 1 : null, pointsAtEntry: i < 8 ? 900 - i * 10 : null }));
}

const digest = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Hashes captured from the code before the group seeding switches; flags omitted must replay identically. */
const GOLDEN: Record<string, string> = {
  '12-4-draw-a': '6d5944d93ba162f6252d11e7729a65f8cce058931bf6ee98c6f014386634a714',
  '12-4-draw-b': 'b35f6a37ae64c5c890d86a8d7413edfa6a3bf60aee4c4ce573ea280a9160ca14',
  '13-3-draw-a': '5771d70018fba028cdc269a63795df5f5c62b05d81b2d6b8928922754766dacb',
};

describe('planDraw GROUP replay (flags omitted)', () => {
  const cases: Array<[string, number, number, string]> = [
    ['12-4-draw-a', 12, 4, 'draw-a'],
    ['12-4-draw-b', 12, 4, 'draw-b'],
    ['13-3-draw-a', 13, 3, 'draw-a'],
  ];
  it.each(cases)('%s keeps its groups, slots and schedule', (key, n, g, seed) => {
    const plan = planDraw(groupParams(n, g), entriesOf(n), seed);
    if (process.env.GOLDEN_PRINT === '1') console.log(key, digest({ groups: plan.groups, rounds: plan.rounds, matches: plan.matches }));
    expect(digest({ groups: plan.groups, rounds: plan.rounds, matches: plan.matches })).toBe(GOLDEN[key]);
  });
});

describe('planDraw MAIN with BYE balance and pins', () => {
  // 10 entries in a bracket of 16 (6 BYEs); 6 seeds pinned into the top half leave it room for 1 BYE pair only.
  const entries: DrawEntry[] = Array.from({ length: 10 }, (_, i) => ({ id: `m${i + 1}`, seed: i < 6 ? i + 1 : null, pointsAtEntry: null }));
  const params = (balanceByesByHalf: boolean) =>
    ({
      kind: 'MAIN', entryCount: 10, seedCount: 6, qualifierCount: 0, groupCount: null, groupSize: null, advancePerGroup: null, bestPlacedCount: null,
      thirdPlaceMatch: false, groupSeedingMode: null, separateByUnit: false, balanceByesByHalf,
      pins: [1, 3, 5, 7, 2, 4].map((position, i) => ({ entryId: `m${i + 1}`, position })),
    }) as unknown as EffectiveParams;

  it('a BYE balance the pins make impossible is refused in Vietnamese', () => {
    expect(() => planDraw(params(true), entries, 'balance')).toThrow(
      expect.objectContaining({ code: 'CANNOT_PLACE', message: 'Không chia đều BYE được với các ghim này; bỏ bớt ghim hoặc tắt chia đều BYE.' }),
    );
  });
});
