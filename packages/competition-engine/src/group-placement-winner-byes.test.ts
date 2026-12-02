import { describe, expect, it } from 'vitest';
import { partnerPosition } from './bracket-size.js';
import { groupCodes } from './group-allocation.js';
import { placeGroupsInKnockout, type GroupKnockoutDraw } from './group-to-knockout-placement.js';
import { createRng } from './seeded-random.js';

const SEEDS = Array.from({ length: 40 }, (_, i) => `wb${i}`);
/**
 * Shapes (groups-places-best) where no layout can give every winner a BYE (or keep best slots off BYEs) without breaking a hard
 * rule. 2 groups x 3 places: both winners with a BYE puts 2nd and 3rd of the other group in one round-1 match (Q6: they play
 * each other in round 1 instead of the winner skipping it).
 */
const WINNER_WITHOUT_BYE_FORCED = ['2-3-0', '2-3-1'];
const BEST_FACES_BYE_FORCED: string[] = [];

const draws = (g: number, n: number, m: number): GroupKnockoutDraw[] =>
  SEEDS.map((seed) => placeGroupsInKnockout({ groupCodes: groupCodes(g), advancePerGroup: n, bestPlacedCount: m, rng: createRng(`${seed}${g}${n}${m}`) }));

const byeFacing = (draw: GroupKnockoutDraw) => {
  const winners = new Set(draw.positions.filter((p) => p.sourceRef?.type === 'GROUP_PLACE' && p.sourceRef.place === 1).map((p) => p.position));
  const byes = draw.positions.filter((p) => p.source === 'BYE').map((p) => partnerPosition(p.position));
  return { winnerByes: byes.filter((p) => winners.has(p)).length, winnerCount: winners.size, byeCount: byes.length };
};
const bestOnBye = (draw: GroupKnockoutDraw) =>
  draw.positions.filter((p) => p.sourceRef?.type === 'BEST_PLACED').some((p) => draw.positions[partnerPosition(p.position) - 1]?.source === 'BYE');

/** Every way to fill positions 2..7 of an 8-bracket (winners A at 1, B at 8) with 2nd/3rd places, BYEs and best slots, rules kept. */
function compliantLayouts(extra: 'BYE' | 'BEST', needBye: (layout: string[]) => boolean): number {
  const labels = ['A2', 'A3', 'B2', 'B3', 'BYE', extra];
  let found = 0;
  const walk = (layout: string[], left: string[]): void => {
    if (left.length === 0) {
      const slots = ['A1', ...layout, 'B8'];
      const groupOf = (label: string) => (/^[AB]\d$/.test(label) ? label[0] : null);
      const rules = slots.every((label, i) => {
        if (label === 'A2' || label === 'A3') return i >= 4; // 2nd and 3rd opposite the winner
        if (label === 'B2' || label === 'B3') return i < 4;
        return true;
      });
      const matches = [0, 2, 4, 6].map((i) => [slots[i] as string, slots[i + 1] as string] as const);
      const clean = matches.every(([a, b]) => (groupOf(a) === null || groupOf(a) !== groupOf(b)) && !(a === 'BYE' && b === 'BYE'));
      if (rules && clean && needBye(slots)) found++;
      return;
    }
    for (const label of new Set(left)) {
      const rest = [...left];
      rest.splice(rest.indexOf(label), 1);
      walk([...layout, label], rest);
    }
  };
  walk([], labels);
  return found;
}

describe('the forced shapes are really forced (exhaustive, 8 positions)', () => {
  it('2 groups x 3 places: no layout keeps the rules and gives a winner a BYE', () => {
    // 2 BYEs (no best slot): both winners with a BYE.
    expect(compliantLayouts('BYE', (s) => s[1] === 'BYE' && s[6] === 'BYE')).toBe(0);
    // 1 BYE + 1 best slot: the BYE next to either winner.
    expect(compliantLayouts('BEST', (s) => s[1] === 'BYE' || s[6] === 'BYE')).toBe(0);
    // Sanity: the brute force does find layouts when the BYEs are not required next to the winners.
    expect(compliantLayouts('BYE', () => true)).toBeGreaterThan(0);
  });
});

describe('BYEs go to the winners first', () => {
  it.each([[5, 3, 2], [7, 4, 5], [7, 4, 6], [4, 3, 1], [6, 4, 3], [8, 3, 4], [5, 1, 2], [6, 2, 3], [3, 1, 2], [7, 1, 3]])(
    '%i groups x %i places + %i best: every winner has a BYE when BYEs allow it, on every seed',
    (g, n, m) => {
      for (const draw of draws(g, n, m)) {
        const { winnerByes, winnerCount, byeCount } = byeFacing(draw);
        expect(winnerByes).toBe(Math.min(winnerCount, byeCount));
      }
    },
  );

  it('a winner lacks a BYE (or a best slot faces one) only in proven forced shapes, on all 40 seeds', () => {
    const lacking: string[] = [];
    const bestFacing: string[] = [];
    for (let g = 1; g <= 8; g++) {
      for (let n = 1; n <= 4; n++) {
        for (let m = 0; m <= g - 1; m++) {
          if (g * n + m < 2) continue;
          const all = draws(g, n, m);
          const lackCount = all.filter((d) => { const f = byeFacing(d); return f.winnerByes < Math.min(f.winnerCount, f.byeCount); }).length;
          const bestCount = all.filter((d) => d.byeCount <= g * n && bestOnBye(d)).length;
          // A forced shape lacks on every seed; a partial count would mean the search, not the bracket, gave the BYE away.
          expect([0, SEEDS.length], `${g}-${n}-${m} winner BYEs`).toContain(lackCount);
          expect([0, SEEDS.length], `${g}-${n}-${m} best on BYE`).toContain(bestCount);
          if (lackCount > 0) lacking.push(`${g}-${n}-${m}`);
          if (bestCount > 0) bestFacing.push(`${g}-${n}-${m}`);
        }
      }
    }
    expect(lacking).toEqual(WINNER_WITHOUT_BYE_FORCED);
    expect(bestFacing).toEqual(BEST_FACES_BYE_FORCED);
  });
});
