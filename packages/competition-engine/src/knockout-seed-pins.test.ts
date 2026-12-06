import { describe, expect, it } from 'vitest';
import { partnerPosition } from './bracket-size.js';
import { generateKnockout } from './knockout-generator.js';
import { applySeedPins } from './knockout-seed-pins.js';
import { seedPositions } from './seed-positions.js';
import { createRng } from './seeded-random.js';
import { DrawParamsError, type DrawEntry, type KnockoutDraw, type PositionPin } from './types.js';

const makeEntries = (count: number, seeded: number): DrawEntry[] =>
  Array.from({ length: count }, (_, i) => ({ id: `E${i + 1}`, seed: i < seeded ? i + 1 : null }));
const at = (draw: KnockoutDraw, id: string) => draw.positions.find((p) => p.entryId === id)?.position as number;
const run = (n: number, seeds: number, pins: PositionPin[], key: string) =>
  generateKnockout({ entries: makeEntries(n, seeds), seedCount: seeds, rng: createRng(key), pins });

describe('applySeedPins', () => {
  it('no pins keeps the seedPositions pattern', () => {
    const seeds = makeEntries(8, 8);
    const slots = seedPositions(16, 8, createRng('p'));
    const result = applySeedPins({ size: 16, seeds, slots, pins: [] });
    expect([...result.positions]).toEqual(seeds.map((e) => [e.id, slots.get(e.seed as number)]));
    expect(result.warnings).toEqual([]);
  });

  it.each([
    ['not a seed', [{ entryId: 'E9', position: 3 }]],
    ['outside the bracket', [{ entryId: 'E3', position: 17 }]],
    ['pinned twice', [{ entryId: 'E3', position: 3 }, { entryId: 'E3', position: 5 }]],
    ['two seeds on one position', [{ entryId: 'E3', position: 3 }, { entryId: 'E4', position: 3 }]],
  ])('refuses a pin %s with INVALID_PIN and the entry id', (_, pins) => {
    const seeds = makeEntries(8, 8);
    try {
      applySeedPins({ size: 16, seeds, slots: seedPositions(16, 8, createRng('x')), pins });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(DrawParamsError);
      expect(error).toMatchObject({ code: 'INVALID_PIN', details: { pinEntryIds: [pins.at(-1)?.entryId] } });
    }
  });
});

describe('generateKnockout with pins', () => {
  it('pin 3 to S/2+1 swaps with seed 4 when the lottery put 4 there; no warning', () => {
    for (let s = 0; s < 20; s++) {
      const draw = run(16, 4, [{ entryId: 'E3', position: 9 }], `a${s}`);
      expect(at(draw, 'E3')).toBe(9);
      expect(at(draw, 'E4')).toBe(8);
      expect([at(draw, 'E1'), at(draw, 'E2')]).toEqual([1, 16]);
      expect(draw.warnings).toBeUndefined();
    }
  });

  it('pin 2 to position 1 swaps seeds 1 and 2 and warns PIN_OFF_PATTERN', () => {
    const draw = run(16, 4, [{ entryId: 'E2', position: 1 }], 'b');
    expect([at(draw, 'E2'), at(draw, 'E1')]).toEqual([1, 16]);
    expect(draw.warnings).toEqual(['PIN_OFF_PATTERN']);
  });

  it('pin to a non-seed slot frees the pattern slot for the draw and warns', () => {
    for (let s = 0; s < 20; s++) {
      const plain = run(16, 4, [], `c${s}`);
      const pinned = run(16, 4, [{ entryId: 'E3', position: 5 }], `c${s}`);
      expect(at(pinned, 'E3')).toBe(5);
      expect(pinned.warnings).toEqual(['PIN_OFF_PATTERN']);
      const freed = pinned.positions[at(plain, 'E3') - 1];
      expect(freed?.source).toBe('ENTRY');
      expect(Number((freed?.entryId as string).slice(1))).toBeGreaterThan(4);
      expect(at(pinned, 'E4')).toBe(at(plain, 'E4'));
    }
  });

  it('BYEs face the actual seed slots after the pins, best seed first', () => {
    for (let s = 0; s < 20; s++) {
      const draw = run(13, 4, [{ entryId: 'E1', position: 6 }, { entryId: 'E3', position: 11 }], `d${s}`);
      expect(draw.byeCount).toBe(3);
      for (const id of ['E1', 'E2', 'E3']) expect(draw.positions[partnerPosition(at(draw, id)) - 1]?.source).toBe('BYE');
      expect(draw.positions[partnerPosition(at(draw, 'E4')) - 1]?.source).toBe('ENTRY');
    }
  });

  it('every entry is placed once and pinned seeds keep their slots with unit separation on', () => {
    for (let s = 0; s < 20; s++) {
      const entries = makeEntries(24, 8).map((e, i) => ({ ...e, unitId: `u${i % 4}` }));
      const pins = [{ entryId: 'E5', position: 2 }, { entryId: 'E7', position: 30 }];
      const draw = generateKnockout({ entries, seedCount: 8, rng: createRng(`e${s}`), pins, separateByUnit: true });
      expect(at(draw, 'E5')).toBe(2);
      expect(at(draw, 'E7')).toBe(30);
      expect(new Set(draw.positions.map((p) => p.entryId).filter(Boolean)).size).toBe(24);
    }
  });
});
