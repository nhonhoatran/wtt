import { describe, expect, it } from 'vitest';
import { partnerPosition } from './bracket-size.js';
import { seedTierPositions } from './bracket-regions.js';
import { generateKnockout } from './knockout-generator.js';
import { knockoutUnitCost, meetRound } from './knockout-unit-separation.js';
import { createRng } from './seeded-random.js';
import type { DrawEntry, KnockoutDraw } from './types.js';

const SIZES = [8, 16, 32, 64, 128];
const DRAWS_PER_SIZE = 40; // 200 random draws in total

interface Case {
  entries: DrawEntry[];
  seedCount: number;
}

/** n in (S/2, S], up to S/4 seeds, 3-12 units of at most S/8 entries each (so a clash-free first round always exists). */
function randomCase(size: number, key: string): Case {
  const rng = createRng(key);
  const n = size / 2 + 1 + rng.int(size / 2);
  const seedCount = rng.int(Math.max(1, size / 4) + 1);
  const unitCount = 3 + rng.int(10);
  const cap = Math.max(1, size / 8);
  const used = new Map<string, number>();
  const entries = Array.from({ length: n }, (_, i): DrawEntry => {
    const unit = `u${rng.int(unitCount)}`;
    const free = (used.get(unit) ?? 0) < cap && rng.int(4) > 0;
    if (free) used.set(unit, (used.get(unit) ?? 0) + 1);
    return { id: `E${i + 1}`, seed: i < seedCount ? i + 1 : null, unitId: free ? unit : null };
  });
  return { entries, seedCount };
}

const draw = (c: Case, key: string) => generateKnockout({ entries: c.entries, seedCount: c.seedCount, rng: createRng(key), separateByUnit: true });
const unitMap = (c: Case) => new Map(c.entries.map((e) => [e.id, e.unitId ?? null]));

function firstRoundClashes(d: KnockoutDraw, units: Map<string, string | null>): number {
  return knockoutUnitCost(d.positions, d.size, (id) => units.get(id)).firstRoundPairs;
}

describe('meetRound', () => {
  it.each([
    [1, 2, 1], [3, 4, 1], [1, 3, 2], [2, 4, 2], [1, 4, 2], [1, 5, 3], [4, 5, 3], [1, 8, 3], [8, 9, 4], [1, 16, 4], [1, 128, 7], [64, 65, 7],
  ])('slots %i and %i first meet in round %i', (p, q, round) => {
    expect(meetRound(p, q)).toBe(round);
    expect(meetRound(q, p)).toBe(round);
  });
});

describe('generateKnockout with unit separation (sweep)', () => {
  for (const size of SIZES) {
    it(`size ${size}: no first-round unit pair, tier seeds stay on tier slots, deterministic`, () => {
      for (let s = 0; s < DRAWS_PER_SIZE; s++) {
        const c = randomCase(size, `case-${size}-${s}`);
        const d = draw(c, `draw-${size}-${s}`);
        const units = unitMap(c);
        expect(firstRoundClashes(d, units), `size ${size} draw ${s}`).toBe(0);
        for (const entry of c.entries.filter((e) => e.seed != null)) {
          const position = d.positions.find((p) => p.entryId === entry.id)?.position as number;
          expect(seedTierPositions(d.size, entry.seed as number)).toContain(position);
        }
        expect(new Set(d.positions.map((p) => p.entryId).filter(Boolean)).size).toBe(c.entries.length);
        for (const p of d.positions) if (p.source === 'BYE') expect(d.positions[partnerPosition(p.position) - 1]?.source).not.toBe('BYE');
        expect(d.unitCost).toBe(knockoutUnitCost(d.positions, d.size, (id) => units.get(id)).cost);
        if (s < 3) expect(draw(c, `draw-${size}-${s}`)).toEqual(d);
      }
    });
  }

  it('leaves no improving swap between two unseeded entries', () => {
    for (const size of [8, 16, 32, 64]) {
      for (let s = 0; s < 8; s++) {
        const c = randomCase(size, `swap-${size}-${s}`);
        const d = draw(c, `swap-draw-${size}-${s}`);
        const units = unitMap(c);
        const cost = (positions: KnockoutDraw['positions']) => knockoutUnitCost(positions, d.size, (id) => units.get(id)).cost;
        const base = cost(d.positions);
        const unseeded = d.positions.filter((p) => p.entryId && c.entries.find((e) => e.id === p.entryId)?.seed == null);
        for (let i = 0; i < unseeded.length; i++) {
          for (let j = i + 1; j < unseeded.length; j++) {
            const [a, b] = [unseeded[i]!, unseeded[j]!];
            const swapped = d.positions.map((p) => (p === a ? { ...p, entryId: b.entryId } : p === b ? { ...p, entryId: a.entryId } : p));
            expect(cost(swapped)).toBeGreaterThanOrEqual(base);
          }
        }
      }
    }
  });

  it('beats the plain draw on unit cost on average', () => {
    let separated = 0;
    let plain = 0;
    for (let s = 0; s < 30; s++) {
      const c = randomCase(32, `avg-${s}`);
      const units = unitMap(c);
      separated += draw(c, `avg-draw-${s}`).unitCost as number;
      const d = generateKnockout({ entries: c.entries, seedCount: c.seedCount, rng: createRng(`avg-draw-${s}`) });
      expect(d.unitCost).toBeUndefined();
      plain += knockoutUnitCost(d.positions, d.size, (id) => units.get(id)).cost;
    }
    expect(separated).toBeLessThan(plain);
  });

  it('a 128 bracket with 32 seeds and 8 units takes under 300 ms', () => {
    const entries = Array.from({ length: 120 }, (_, i) => ({ id: `E${i + 1}`, seed: i < 32 ? i + 1 : null, unitId: `u${i % 8}` }));
    const started = performance.now();
    const d = generateKnockout({ entries, seedCount: 32, rng: createRng('perf'), separateByUnit: true });
    expect(performance.now() - started).toBeLessThan(300);
    expect(d.matches).toHaveLength(127);
  });
});
