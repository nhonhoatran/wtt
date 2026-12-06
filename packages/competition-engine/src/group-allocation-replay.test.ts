import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allocateGroups } from './group-allocation.js';
import { createRng } from './seeded-random.js';
import type { DrawEntry } from './types.js';

/**
 * Replay guard: draws made without the new switches must stay byte-identical for the same random seed.
 * The golden file was captured from the pre-02b code. Regenerate only on purpose: GOLDEN_WRITE=1.
 */
const GOLDEN_URL = new URL('./group-allocation-golden.json', import.meta.url);
const SHAPES: ReadonlyArray<readonly [number, number]> = [[9, 3], [12, 4], [13, 3], [16, 4], [23, 6], [40, 8], [64, 16]];

/** Mixed seeded / points-only / unseeded entries, with a seed gap and tied points. */
function entriesOf(n: number, groupCount: number): DrawEntry[] {
  return Array.from({ length: n }, (_, i) => {
    const entry: DrawEntry = { id: `e${i + 1}` };
    if (i < groupCount + 2) entry.seed = i < 2 ? i + 1 : i + 2;
    else if (i % 3 === 0) entry.pointsAtEntry = 1000 - (i % 7) * 50;
    return entry;
  });
}

function snapshot(explicit = false): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [n, g] of SHAPES) {
    for (let s = 0; s < 40; s++) {
      const groups = allocateGroups({ entries: entriesOf(n, g), groupCount: g, rng: createRng(`s${s}`), ...(explicit && { mode: 'POT_ORDER' as const, separateByUnit: false }) });
      out[`${n}-${g}-s${s}`] = groups.map((grp) => `${grp.code}:${grp.members.map((m) => `${m.entryId}.${m.slot}`).join(',')}`);
    }
  }
  return out;
}

describe('allocateGroups replay (flags off)', () => {
  if (process.env.GOLDEN_WRITE === '1') {
    it('writes the golden file', () => {
      writeFileSync(GOLDEN_URL, `${JSON.stringify(snapshot(), null, 1)}\n`);
    });
    return;
  }
  it('matches the golden captured before the group seeding modes', () => {
    expect(snapshot()).toEqual(JSON.parse(readFileSync(GOLDEN_URL, 'utf8')));
  });

  it('replays the same golden when the API passes POT_ORDER and false explicitly', () => {
    expect(snapshot(true)).toEqual(JSON.parse(readFileSync(GOLDEN_URL, 'utf8')));
  });
});
