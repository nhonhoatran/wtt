import { describe, expect, it } from 'vitest';
import { partnerPosition } from './bracket-size.js';
import { halfOf } from './bracket-regions.js';
import { generateKnockout } from './knockout-generator.js';
import { createRng } from './seeded-random.js';
import type { DrawEntry, KnockoutDraw } from './types.js';

const makeEntries = (count: number, seeded: number): DrawEntry[] =>
  Array.from({ length: count }, (_, i) => ({ id: `E${i + 1}`, seed: i < seeded ? i + 1 : null }));

/** Seeds of each half (best first) and whether each faces a BYE. */
function halves(draw: KnockoutDraw, seedCount: number) {
  const seedOf = (id?: string) => (id ? Number(id.slice(1)) : Infinity);
  return [1, 2].map((half) => {
    const seeds = draw.positions
      .filter((p) => p.source === 'ENTRY' && seedOf(p.entryId) <= seedCount && halfOf(p.position, draw.size) === half)
      .sort((a, b) => seedOf(a.entryId) - seedOf(b.entryId));
    return {
      byes: draw.positions.filter((p) => p.source === 'BYE' && halfOf(p.position, draw.size) === half).length,
      facing: seeds.map((p) => draw.positions[partnerPosition(p.position) - 1]?.source === 'BYE'),
    };
  });
}

describe('generateKnockout with balanceByesByHalf', () => {
  for (const size of [8, 16, 32, 64]) {
    it(`size ${size}: every seed count and BYE count splits BYEs within one, best seeds of each half first`, () => {
      for (let seedCount = 0; seedCount <= size / 2; seedCount++) {
        for (let byes = 0; byes < size / 2; byes++) {
          const n = size - byes;
          if (seedCount > n) continue;
          const draw = generateKnockout({ entries: makeEntries(n, seedCount), seedCount, rng: createRng(`${size}-${seedCount}-${byes}`), balanceByesByHalf: true });
          const [top, bottom] = halves(draw, seedCount);
          const label = `size ${size} seeds ${seedCount} byes ${byes}`;
          expect(Math.abs(top!.byes - bottom!.byes), label).toBeLessThanOrEqual(1);
          expect(top!.byes + bottom!.byes, label).toBe(byes);
          for (const half of [top!, bottom!]) {
            // BYEs of a half go to its best seeds: the seeds facing one are a prefix of the half's seed order.
            const facing = half.facing.filter(Boolean).length;
            expect(half.facing, label).toEqual(half.facing.map((_, i) => i < facing));
            expect(facing, label).toBe(Math.min(half.byes, half.facing.length));
          }
        }
      }
    });
  }

  it('6 BYEs in a 32 bracket with 8 seeds split 3/3 even when seeds 5-8 land lopsided', () => {
    for (let s = 0; s < 30; s++) {
      const draw = generateKnockout({ entries: makeEntries(26, 8), seedCount: 8, rng: createRng(`lop-${s}`), balanceByesByHalf: true });
      const [top, bottom] = halves(draw, 8);
      expect([top!.byes, bottom!.byes]).toEqual([3, 3]);
    }
  });

  it('off keeps the seed-order allocation (BYEs to seeds 1..6 wherever they stand)', () => {
    for (let s = 0; s < 10; s++) {
      const draw = generateKnockout({ entries: makeEntries(26, 8), seedCount: 8, rng: createRng(`off-${s}`), balanceByesByHalf: false });
      for (let seed = 1; seed <= 6; seed++) {
        const position = draw.positions.find((p) => p.entryId === `E${seed}`)?.position as number;
        expect(draw.positions[partnerPosition(position) - 1]?.source).toBe('BYE');
      }
    }
  });
});
