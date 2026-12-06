import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateKnockout } from './knockout-generator.js';
import { createRng } from './seeded-random.js';
import type { DrawEntry } from './types.js';

/**
 * Replay guard: knockout draws made without pins, unit separation or bye balance must stay byte-identical for the same
 * random seed. The golden file was captured from the pre-02c code. Regenerate only on purpose: GOLDEN_WRITE=1.
 */
const GOLDEN_URL = new URL('./knockout-golden.json', import.meta.url);
const ENTRY_COUNTS = [5, 8, 12, 16, 24, 33, 64, 100];
const SEED_COUNTS = [0, 2, 4, 8, 16];
const QUALIFIER_SLOTS = [0, 2];

/** Seeds 1..16 on the first entries, three units spread over everyone (they must not matter while the switch is off). */
function entriesOf(n: number): DrawEntry[] {
  return Array.from({ length: n }, (_, i) => ({ id: `e${i + 1}`, seed: i < 16 ? i + 1 : null, unitId: `u${i % 3}` }));
}

function caseHash(n: number, seedCount: number, qualifierSlots: number, explicit: boolean): string {
  const draws = Array.from({ length: 40 }, (_, s) => {
    try {
      const draw = generateKnockout({
        entries: entriesOf(n),
        seedCount,
        qualifierSlots,
        rng: createRng(`s${s}`),
        ...(explicit && { pins: [], separateByUnit: false, balanceByesByHalf: false }),
      });
      return JSON.stringify(draw);
    } catch (error) {
      return `throws:${(error as { code?: string }).code ?? 'unknown'}`;
    }
  });
  return createHash('sha256').update(draws.join('\n')).digest('hex');
}

function snapshot(explicit = false): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of ENTRY_COUNTS) {
    for (const seedCount of SEED_COUNTS) {
      for (const q of QUALIFIER_SLOTS) out[`${n}-${seedCount}-${q}`] = caseHash(n, seedCount, q, explicit);
    }
  }
  return out;
}

describe('generateKnockout replay (switches off)', () => {
  if (process.env.GOLDEN_WRITE === '1') {
    it('writes the golden file', () => {
      writeFileSync(GOLDEN_URL, `${JSON.stringify(snapshot(), null, 1)}\n`);
    });
    return;
  }
  it('matches the golden captured before seed pins and knockout unit separation', () => {
    expect(snapshot()).toEqual(JSON.parse(readFileSync(GOLDEN_URL, 'utf8')));
  });

  it('replays the same golden when the API passes empty pins and false switches explicitly', () => {
    expect(snapshot(true)).toEqual(JSON.parse(readFileSync(GOLDEN_URL, 'utf8')));
  });
});
