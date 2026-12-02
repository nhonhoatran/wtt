import { describe, expect, it } from 'vitest';
import { assignBestPlaced } from './best-placed-assignment.js';
import { groupLayoutIssues } from './bracket-regions.js';
import { groupCodes } from './group-allocation.js';
import { placeGroupsInKnockout } from './group-to-knockout-placement.js';
import { createRng } from './seeded-random.js';
import type { BracketPositionData } from './types.js';

const group = (position: number, code: string, place: number): BracketPositionData => ({
  section: 1, position, source: 'GROUP_PLACE', sourceRef: { type: 'GROUP_PLACE', group: code, place },
});
const best = (position: number, place: number): BracketPositionData => ({
  section: 1, position, source: 'BEST_PLACED', sourceRef: { type: 'BEST_PLACED', place, index: 1 },
});
const bye = (position: number): BracketPositionData => ({ section: 1, position, source: 'BYE' });
const entryOf = (code: string) => ({ entryId: `e-${code}`, group: code });

describe('exchange on a hand-built N=2, G=3 layout (best third faces its own winner)', () => {
  // 1:A1 2:B2 | 3:best 4:C1 | 5:A2 6:C2 | 7:bye 8:B1  -- valid seeding/halves; only B2 can trade places with slot 3
  const positions = [group(1, 'A', 1), group(2, 'B', 2), best(3, 3), group(4, 'C', 1), group(5, 'A', 2), group(6, 'C', 2), bye(7), group(8, 'B', 1)];
  const input = { positions, size: 8, groupCodes: ['A', 'B', 'C'], entries: [entryOf('C')], rng: createRng('n2'), allowExchange: true };

  it('swaps once with the group slot that keeps every rule, and records it', () => {
    const out = assignBestPlaced(input);
    expect(out.exchanges).toEqual([{ from: 3, to: 2 }]);
    expect(out.firstRoundClashes).toBe(0);
    expect(out.positions[1]).toMatchObject({ source: 'ENTRY', entryId: 'e-C', sourceRef: { type: 'BEST_PLACED' } });
    expect(out.positions[2]).toEqual({ section: 1, position: 3, source: 'GROUP_PLACE', sourceRef: { type: 'GROUP_PLACE', group: 'B', place: 2 } });
    expect(out.positions[6]).toEqual(bye(7));
    expect(groupLayoutIssues(out.positions, 8, ['A', 'B', 'C'])).toMatchObject({ seeding: 0, halves: 0, firstRound: 0 });
  });

  it('keeps the clash and reports it when exchange is not allowed', () => {
    const out = assignBestPlaced({ ...input, allowExchange: false });
    expect(out.exchanges).toEqual([]);
    expect(out.firstRoundClashes).toBe(1);
    expect(out.positions[2]).toMatchObject({ entryId: 'e-C' });
  });

  it('does not leave a stale entry id on the slot that becomes a group slot', () => {
    const filled = positions.map((p) => (p.position === 3 ? { ...p, source: 'ENTRY' as const, entryId: 'old' } : p));
    const out = assignBestPlaced({ ...input, positions: filled });
    expect(out.positions[2]?.entryId).toBeUndefined();
  });
});

describe('exchange on placeGroupsInKnockout layouts (runner-up slot of z becomes best-placed, partner group w supplies the entry)', () => {
  function clashingLayout(groups: number, z: string) {
    const draw = placeGroupsInKnockout({ groupCodes: groupCodes(groups), advancePerGroup: 2, rng: createRng(`layout-${groups}`) });
    const at = (code: string, place: number) =>
      draw.positions.find((p) => p.sourceRef?.type === 'GROUP_PLACE' && p.sourceRef.group === code && p.sourceRef.place === place) as BracketPositionData;
    const slot = at(z, 2);
    const partner = draw.positions.find((p) => p.position === (slot.position % 2 === 1 ? slot.position + 1 : slot.position - 1));
    if (partner?.sourceRef?.type !== 'GROUP_PLACE' || partner.sourceRef.place !== 1) return null;
    const w = partner.sourceRef.group;
    const removed = at(w, 2).position;
    const positions = draw.positions.map((p): BracketPositionData => (p.position === slot.position ? best(p.position, 2) : p.position === removed ? bye(p.position) : p));
    return { positions, size: draw.size, w, codes: groupCodes(groups), slot: slot.position };
  }
  const layouts = [2, 3, 4, 5, 6, 7, 8, 12, 16].flatMap((g) => groupCodes(g).flatMap((z) => clashingLayout(g, z) ?? []));

  it('every exchange is a single recorded swap leaving 0 clashes and valid group slots; byes never move', () => {
    const kinds = new Set<string>();
    for (const { positions, size, codes, w, slot } of layouts) {
      const run = (seed: string) => assignBestPlaced({ positions, size, groupCodes: codes, entries: [entryOf(w)], rng: createRng(seed), allowExchange: true });
      const out = run('s');
      expect(run('s')).toEqual(out);
      // bye holders = labels of the slots facing a BYE: the same before and after
      const byeHolders = (rows: readonly BracketPositionData[]) =>
        rows.filter((p) => p.source === 'BYE').map((p) => JSON.stringify(rows.find((q) => q.position === (p.position % 2 === 1 ? p.position + 1 : p.position - 1))?.sourceRef)).sort();
      expect(byeHolders(out.positions)).toEqual(byeHolders(positions));
      if (out.exchanges.length === 0) {
        expect(out.firstRoundClashes).toBe(1); // no rule-keeping swap exists: reported, not hidden
        continue;
      }
      expect(out.exchanges).toHaveLength(1);
      expect(out.firstRoundClashes).toBe(0);
      kinds.add(out.exchanges[0]?.from === slot ? 'best-slot' : 'partner-tier');
      const moved = out.positions.filter((p, i) => p.sourceRef !== positions[i]?.sourceRef).map((p) => p.position);
      expect(moved.sort((a, b) => a - b)).toEqual([out.exchanges[0]?.from, out.exchanges[0]?.to].sort((a, b) => (a as number) - (b as number)));
      const issues = groupLayoutIssues(out.positions, size, codes);
      expect([issues.seeding, issues.halves, issues.firstRound]).toEqual([0, 0, 0]);
    }
    expect([...kinds].sort()).toEqual(['best-slot', 'partner-tier']);
  });

  it('reports one clash and moves nothing when exchange is not allowed', () => {
    expect(layouts.length).toBeGreaterThan(0);
    for (const { positions, size, codes, w, slot } of layouts) {
      const out = assignBestPlaced({ positions, size, groupCodes: codes, entries: [entryOf(w)], rng: createRng('n'), allowExchange: false });
      expect(out.firstRoundClashes).toBe(1);
      expect(out.exchanges).toEqual([]);
      expect(out.positions.find((p) => p.position === slot)?.entryId).toBe(`e-${w}`);
    }
  });
});
