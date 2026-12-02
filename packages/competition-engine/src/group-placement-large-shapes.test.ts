import { describe, expect, it } from 'vitest';
import { groupLayoutIssues } from './bracket-regions.js';
import { groupCodes } from './group-allocation.js';
import { previewDraw } from './draw-preview.js';
import { placeGroupsInKnockout } from './group-to-knockout-placement.js';
import { createRng } from './seeded-random.js';

const place = (g: number, n: number, m: number, seed: string) =>
  placeGroupsInKnockout({ groupCodes: groupCodes(g), advancePerGroup: n, bestPlacedCount: m, rng: createRng(seed) });
const manySeeds = Array.from({ length: 60 }, (_, i) => `big${i}`);

describe('21 groups x 3 places', () => {
  it.each([0, 1])('never throws with %i best-placed slots, keeps the hard rules, relaxed means a quarter clash', (m) => {
    let relaxedSeen = 0;
    for (const seed of manySeeds) {
      const draw = place(21, 3, m, seed);
      const issues = groupLayoutIssues(draw.positions, draw.size, groupCodes(21));
      expect([issues.seeding, issues.halves, issues.firstRound]).toEqual([0, 0, 0]);
      expect(draw.relaxed, seed).toBe(issues.quarters > 0);
      if (draw.relaxed) relaxedSeen++;
    }
    // The 21-3 seeds crowd one quarter on some draws, so the relaxed branch is exercised for real (and stays rare).
    expect(relaxedSeen).toBeGreaterThan(0);
    expect(relaxedSeen).toBeLessThan(manySeeds.length);
  });
});

describe('every shape the preview accepts places', () => {
  it('G 1..26 x 1..4 places x 0..G-1 best (up to size 128) never throws and keeps the hard rules', () => {
    for (let g = 1; g <= 26; g++) {
      for (let n = 1; n <= 4; n++) {
        for (let m = 0; m <= g - 1; m++) {
          if (g * n + m > 128 || g * n + m < 2) continue;
          const entries = g * Math.max(3, n + 1);
          expect(() => previewDraw({ kind: 'GROUP', entryCount: entries, groupCount: g, advancePerGroup: n, bestPlacedCount: m }), `${g}-${n}-${m}`).not.toThrow();
          const draw = place(g, n, m, `sweep${g}-${n}-${m}`);
          const issues = groupLayoutIssues(draw.positions, draw.size, groupCodes(g));
          expect([issues.seeding, issues.halves, g > 1 ? issues.firstRound : 0], `${g}-${n}-${m}`).toEqual([0, 0, 0]);
          expect(draw.relaxed, `${g}-${n}-${m}`).toBe(issues.quarters > 0);
        }
      }
    }
  }, 300_000);
});
