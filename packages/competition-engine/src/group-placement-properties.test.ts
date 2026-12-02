import { describe, expect, it } from 'vitest';
import { partnerPosition } from './bracket-size.js';
import { groupLayoutIssues } from './bracket-regions.js';
import { groupCodes } from './group-allocation.js';
import { placeGroupsInKnockout, type GroupKnockoutDraw } from './group-to-knockout-placement.js';
import { createRng } from './seeded-random.js';

const SEEDS = ['p', 'q', 'r'];
/** Shapes (groups-places-best) where a preferred rule gives way; pinned so any change is noticed. */
const QUARTERS_RELAXED: string[] = []; // none: every shape up to 8 groups keeps its quarters apart

function* shapes(): Generator<{ g: number; n: number; m: number }> {
  for (let g = 1; g <= 8; g++) for (let n = 1; n <= 4; n++) for (let m = 0; m <= g - 1; m++) if (g * n + m >= 2) yield { g, n, m };
}

const groupAt = (draw: GroupKnockoutDraw, position: number): string | null => {
  const ref = draw.positions[position - 1]?.sourceRef;
  return ref?.type === 'GROUP_PLACE' ? ref.group : null;
};

describe('group placement performance', () => {
  it.each([
    { g: 16, n: 4, m: 0, limit: 200 },
    { g: 21, n: 3, m: 5, limit: 200 },
    { g: 12, n: 4, m: 7, limit: 200 },
    // Worst shapes of the full sweep (many best-placed slots, size 64-128): well under a second.
    { g: 26, n: 3, m: 25, limit: 1000 },
    { g: 22, n: 3, m: 21, limit: 1000 },
    { g: 21, n: 4, m: 20, limit: 1000 },
    { g: 16, n: 4, m: 15, limit: 1000 },
    { g: 12, n: 3, m: 11, limit: 1000 },
  ])('$g groups x $n places + $m best-placed places in under $limit ms with every hard rule kept', ({ g, n, m, limit }) => {
    const codes = groupCodes(g);
    for (const seed of SEEDS) {
      const started = performance.now();
      const draw = placeGroupsInKnockout({ groupCodes: codes, advancePerGroup: n, bestPlacedCount: m, rng: createRng(`perf${seed}`) });
      expect(performance.now() - started).toBeLessThan(limit);
      const issues = groupLayoutIssues(draw.positions, draw.size, codes);
      expect([issues.seeding, issues.halves, issues.firstRound]).toEqual([0, 0, 0]);
      expect(draw.positions.filter((p) => p.source === 'GROUP_PLACE')).toHaveLength(g * n);
    }
  });
});

describe('group placement properties (G 1-8, 1-4 places, 0..G-1 best-placed)', () => {
  it('keeps every hard rule on every shape and seed; preferred rules give way only on pinned shapes', () => {
    const relaxed = new Set<string>();
    for (const { g, n, m } of shapes()) {
      const codes = groupCodes(g);
      const shape = `${g}-${n}-${m}`;
      for (const seed of SEEDS) {
        const draw = placeGroupsInKnockout({ groupCodes: codes, advancePerGroup: n, bestPlacedCount: m, rng: createRng(`${seed}${shape}`) });
        const label = `${shape}/${seed}`;
        expect(draw.positions.map((p) => p.position), label).toEqual(Array.from({ length: draw.size }, (_, i) => i + 1));
        expect(draw.positions.filter((p) => p.source === 'BYE').length, label).toBe(draw.byeCount);
        const issues = groupLayoutIssues(draw.positions, draw.size, codes);
        expect(issues.seeding, label).toBe(0);
        expect(issues.halves, label).toBe(0);
        if (g >= 2) expect(issues.firstRound, label).toBe(0);
        expect(draw.relaxed, label).toBe(issues.quarters > 0);
        if (draw.relaxed) relaxed.add(shape);

        const best = draw.positions.filter((p) => p.sourceRef?.type === 'BEST_PLACED');
        expect(best.map((p) => p.sourceRef), label).toEqual(
          Array.from({ length: m }, (_, i) => ({ type: 'BEST_PLACED', place: n + 1, index: i + 1 })),
        );
        const opponents: string[] = [];
        for (const b of best) {
          const partner = partnerPosition(b.position);
          const opponent = groupAt(draw, partner);
          if (opponent !== null) opponents.push(opponent);
        }
        expect(new Set(opponents).size, `${label} best opponents from distinct groups`).toBe(opponents.length);
      }
    }
    expect([...relaxed].sort()).toEqual(QUARTERS_RELAXED);
  });
});
