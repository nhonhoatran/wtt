import { describe, expect, it } from 'vitest';
import { assignBestPlaced } from './best-placed-assignment.js';
import { bracketSize } from './bracket-size.js';
import { groupCodes } from './group-allocation.js';
import { createRng } from './seeded-random.js';
import type { BracketPositionData } from './types.js';

const group = (position: number, code: string, place: number): BracketPositionData => ({
  section: 1, position, source: 'GROUP_PLACE', sourceRef: { type: 'GROUP_PLACE', group: code, place },
});
const best = (position: number, index: number, place = 2): BracketPositionData => ({
  section: 1, position, source: 'BEST_PLACED', sourceRef: { type: 'BEST_PLACED', place, index },
});
const bye = (position: number): BracketPositionData => ({ section: 1, position, source: 'BYE' });
const entryOf = (code: string) => ({ entryId: `e-${code}`, group: code });
const combos = <T,>(items: readonly T[], k: number): T[][] =>
  k === 0 ? [[]] : items.flatMap((x, i) => combos(items.slice(i + 1), k - 1).map((rest) => [x, ...rest]));

/** Best slot i faces group slot i of a round-robin list; the rest of the list follows, byes pad to the bracket size. */
function pairLayout(groups: number, advance: number, bestCount: number) {
  const codes = groupCodes(groups);
  const list = Array.from({ length: advance }, (_, place) => codes.map((code) => ({ code, place: place + 1 }))).flat();
  const size = bracketSize(list.length + bestCount);
  const positions: BracketPositionData[] = [];
  list.forEach((item, i) => {
    positions.push(group(positions.length + 1, item.code, item.place));
    if (i < bestCount) positions.push(best(positions.length + 1, i + 1, advance + 1));
  });
  while (positions.length < size) positions.push(bye(positions.length + 1));
  return { codes, positions, size };
}

/** Kuhn's augmenting-path matching: can every entry take a slot whose first-round partner is not its own group? */
function perfectCleanMatching(entryGroups: string[], slotPartnerGroups: string[]): boolean {
  const owner = new Array<number>(slotPartnerGroups.length).fill(-1);
  const tryEntry = (e: number, seen: boolean[]): boolean => {
    for (let s = 0; s < slotPartnerGroups.length; s++) {
      if (seen[s] || slotPartnerGroups[s] === entryGroups[e]) continue;
      seen[s] = true;
      if (owner[s] === -1 || tryEntry(owner[s] as number, seen)) {
        owner[s] = e;
        return true;
      }
    }
    return false;
  };
  return entryGroups.every((_, e) => tryEntry(e, []));
}

describe('assignBestPlaced: distinct partners (exhaustive G 2..6, N 1..2)', () => {
  for (let groups = 2; groups <= 6; groups++) {
    for (const advance of [1, 2]) {
      it(`G=${groups} N=${advance}: fills every slot, no rematch for M >= 2, exchange never needed`, () => {
        for (let m = 1; m <= groups - 1; m++) {
          const { codes, positions, size } = pairLayout(groups, advance, m);
          for (const chosen of combos(codes, m)) {
            const out = assignBestPlaced({ positions, size, groupCodes: codes, entries: chosen.map(entryOf), rng: createRng('x'), allowExchange: false });
            const filled = out.positions.filter((p) => p.sourceRef?.type === 'BEST_PLACED');
            expect(filled.every((p) => p.source === 'ENTRY' && p.entryId?.startsWith('e-'))).toBe(true);
            expect(new Set(filled.map((p) => p.entryId)).size).toBe(m);
            const partnerGroups = filled.map((p) => (positions.find((q) => q.position === p.position - 1)?.sourceRef as { group: string }).group);
            expect(out.firstRoundClashes === 0).toBe(perfectCleanMatching(chosen, partnerGroups));
            if (m >= 2) expect(out.firstRoundClashes).toBe(0);
          }
        }
      });
    }
  }
});

describe('assignBestPlaced: exact fill on large brackets', () => {
  /** Size 64 (or 128): 16 (26) groups, place 1 slots in pairs with best slots 1..M, place 2 slots after, byes pad. */
  function bigLayout(groups: number, bestCount: number) {
    const codes = groupCodes(groups);
    const positions: BracketPositionData[] = [];
    codes.forEach((code, i) => {
      positions.push(group(positions.length + 1, code, 1));
      if (i < bestCount) positions.push(best(positions.length + 1, i + 1, 3));
    });
    codes.forEach((code) => positions.push(group(positions.length + 1, code, 2)));
    const size = bracketSize(positions.length);
    while (positions.length < size) positions.push(bye(positions.length + 1));
    return { codes, positions, size };
  }

  it('finds a clash-free fill exactly when a Kuhn matching says one exists (size 64)', () => {
    const rng = createRng('big');
    let cleanCases = 0;
    for (let trial = 0; trial < 150; trial++) {
      const m = 1 + rng.int(8);
      const { codes, positions, size } = bigLayout(16, m);
      expect(size).toBe(64);
      const chosen = rng.shuffle(codes).slice(0, m);
      const out = assignBestPlaced({ positions, size, groupCodes: codes, entries: chosen.map(entryOf), rng: createRng(`t${trial}`), allowExchange: false });
      // slot i of the layout faces the place-1 slot of group i (codes order)
      const partnerGroups = positions.filter((p) => p.sourceRef?.type === 'BEST_PLACED').map((p) => (positions[p.position - 2]?.sourceRef as { group: string }).group);
      const clean = perfectCleanMatching(chosen, partnerGroups);
      expect(out.firstRoundClashes === 0).toBe(clean);
      if (clean) cleanCases++;
    }
    expect(cleanCases).toBeGreaterThan(50);
  });

  it('assigns 25 entries on a size-128 bracket quickly and without rematch', () => {
    const { codes, positions, size } = bigLayout(26, 25);
    expect(size).toBe(128);
    const started = Date.now();
    const out = assignBestPlaced({ positions, size, groupCodes: codes, entries: codes.slice(0, 25).map(entryOf), rng: createRng('speed'), allowExchange: true });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(out.firstRoundClashes).toBe(0);
    expect(out.exchanges).toEqual([]);
  });
});

describe('assignBestPlaced: input checks', () => {
  const { codes, positions, size } = pairLayout(3, 2, 2);
  const run = (entries: { entryId: string; group: string }[]) =>
    assignBestPlaced({ positions, size, groupCodes: codes, entries, rng: createRng('x'), allowExchange: false });
  it('throws when the entry count differs from the slots', () => {
    expect(() => run([entryOf('A')])).toThrow(/slots/);
  });
  it('throws on duplicate entries or two entries of one group', () => {
    expect(() => run([entryOf('A'), entryOf('A')])).toThrow(/distinct/);
    expect(() => run([entryOf('A'), { entryId: 'other', group: 'A' }])).toThrow(/distinct/);
  });
  it('exempts a one-group draw from rematches', () => {
    const one = pairLayout(1, 1, 1);
    const out = assignBestPlaced({ positions: one.positions, size: one.size, groupCodes: one.codes, entries: [entryOf('A')], rng: createRng('x'), allowExchange: true });
    expect(out.firstRoundClashes).toBe(0);
  });
});
