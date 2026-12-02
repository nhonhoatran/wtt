import { describe, expect, it } from 'vitest';
import { assignBestPlaced } from './best-placed-assignment.js';
import { firstRoundPartner } from './bracket-regions.js';
import { groupCodes } from './group-allocation.js';
import { placeGroupsInKnockout } from './group-to-knockout-placement.js';
import { createRng } from './seeded-random.js';
import type { BracketPositionData } from './types.js';

/** Property test: best-placed assignment over real placeGroupsInKnockout layouts (not hand-built ones). */

const SEEDS = ['a', 'b', 'c'];
const MAX_COMBOS = 8;
/** Loose per-assignment wall-clock guard: the regression it catches took 3.8 s to 108 s, so 1 s tolerates parallel turbo load but still trips on it. */
const MAX_ASSIGN_MS = 1000;
/** M = 1 shapes (`N-G`) with an unfixable rematch: one slot over a power of two (1-16, 2-16 included), 2-3, 3-3; 3-6 and 3-11 are seed-dependent. */
const UNFIXABLE_M1 = new Set(['1-2', '1-4', '1-8', '1-16', '2-2', '2-3', '2-4', '2-8', '2-16', '3-2', '3-3', '3-6', '3-11']);

const groupOf = (p: BracketPositionData | undefined): string | undefined => (p?.sourceRef?.type === 'GROUP_PLACE' ? p.sourceRef.group : undefined);
const label = (p: BracketPositionData): string => {
  const r = p.sourceRef;
  if (r?.type === 'GROUP_PLACE') return `G${r.group}/${r.place}`;
  if (r?.type === 'BEST_PLACED') return `B${r.place}/${r.index}`;
  return p.source;
};
const byeHolders = (positions: readonly BracketPositionData[]): string[] => {
  const at = new Map(positions.map((p) => [p.position, p]));
  return positions.filter((p) => at.get(firstRoundPartner(p.position))?.source === 'BYE' && p.source !== 'BYE').map(label).sort();
};
const clashesOf = (positions: readonly BracketPositionData[]): number => {
  const at = new Map(positions.map((p) => [p.position, p]));
  return positions.filter((p) => p.source === 'ENTRY' && p.entryId?.slice(2) === groupOf(at.get(firstRoundPartner(p.position)))).length;
};
const combos = <T,>(items: readonly T[], k: number): T[][] =>
  k === 0 ? [[]] : items.flatMap((x, i) => combos(items.slice(i + 1), k - 1).map((rest) => [x, ...rest]));

/** Kuhn matching: can every entry take a best slot whose first-round partner is not its own group? */
function clashFreeExists(positions: readonly BracketPositionData[], groups: readonly string[]): boolean {
  const at = new Map(positions.map((p) => [p.position, p]));
  const slots = positions.filter((p) => p.source === 'BEST_PLACED').map((p) => groupOf(at.get(firstRoundPartner(p.position))));
  const owner = new Array<number>(slots.length).fill(-1);
  const place = (e: number, seen: boolean[]): boolean => {
    for (let s = 0; s < slots.length; s++) {
      if (seen[s] || slots[s] === groups[e]) continue;
      seen[s] = true;
      if (owner[s] === -1 || place(owner[s] as number, seen)) { owner[s] = e; return true; }
    }
    return false;
  };
  return groups.every((_, e) => place(e, new Array<boolean>(slots.length).fill(false)));
}

/** Deterministic sample of at most MAX_COMBOS candidate-group sets. */
function sampleSets(codes: readonly string[], m: number, seed: string): string[][] {
  const rng = createRng(`s${seed}`);
  if (m === 1) return codes.map((c) => [c]);
  if (codes.length <= 12) {
    const all = combos(codes, m);
    return all.length <= MAX_COMBOS ? all : rng.shuffle(all).slice(0, MAX_COMBOS);
  }
  return Array.from({ length: MAX_COMBOS }, () => rng.shuffle(codes).slice(0, m).sort());
}

describe('best-placed assignment over real P27b layouts', () => {
  it('holds the clash, matching, bye-holder, exchange-count and runtime properties', () => {
    const m1Clashes = new Set<string>();
    const failures: string[] = [];
    let assignments = 0;
    let worstMs = 0;
    for (let g = 2; g <= 26; g++) {
      const codes = groupCodes(g);
      for (let n = 1; n <= 3; n++) {
        const ms = [...new Set([1, 2, 3, Math.floor(g / 2), g - 2, g - 1])].filter((m) => m >= 1 && m <= g - 1);
        for (const m of ms) {
          if (g * n + m > 64) continue;
          for (const seed of SEEDS) {
            const tag = `G${g} N${n} M${m} ${seed}`;
            const draw = placeGroupsInKnockout({ groupCodes: codes, advancePerGroup: n, bestPlacedCount: m, rng: createRng(`${seed}${g}-${n}-${m}`) });
            const before = byeHolders(draw.positions);
            for (const chosen of sampleSets(codes, m, tag)) {
              const entries = chosen.map((c) => ({ entryId: `e-${c}`, group: c }));
              const feasible = clashFreeExists(draw.positions, chosen);
              for (const allowExchange of [false, true]) {
                const t = performance.now();
                const out = assignBestPlaced({ positions: draw.positions, size: draw.size, groupCodes: codes, entries, rng: createRng('r'), allowExchange });
                const elapsed = performance.now() - t;
                worstMs = Math.max(worstMs, elapsed);
                assignments++;
                const where = `${tag} [${chosen}] ex=${allowExchange}`;
                if (elapsed > MAX_ASSIGN_MS) failures.push(`slow ${elapsed.toFixed(0)}ms ${where}`);
                if (clashesOf(out.positions) !== out.firstRoundClashes) failures.push(`reported clashes != actual ${where}`);
                if (feasible && out.firstRoundClashes !== 0) failures.push(`clash-free fill exists but ${out.firstRoundClashes} clashes ${where}`);
                if (m >= 2 && out.firstRoundClashes !== 0) failures.push(`M>=2 clash ${where}`);
                if (m === 1 && allowExchange && out.firstRoundClashes > 0) m1Clashes.add(`${n}-${g}`);
                if (out.exchanges.length > 1 || (!allowExchange && out.exchanges.length > 0)) failures.push(`exchanges ${out.exchanges.length} ${where}`);
                if (byeHolders(out.positions).join() !== before.join()) failures.push(`bye holders changed ${where}`);
              }
            }
          }
        }
      }
    }
    const unexpected = [...m1Clashes].filter((s) => !UNFIXABLE_M1.has(s));
    expect(failures.slice(0, 10)).toEqual([]);
    expect(unexpected).toEqual([]);
    expect(assignments).toBeGreaterThan(1000);
    expect(worstMs).toBeLessThan(MAX_ASSIGN_MS);
  }, 60_000);
});
