import { groupLayoutIssues, halfOf, type GroupLayoutIssues } from './bracket-regions.js';
import { BracketUnits } from './knockout-unit-separation.js';
import type { BracketPositionData } from './types.js';

export interface GroupPlaceUnitExchangeInput {
  positions: readonly BracketPositionData[];
  size: number;
  groupCodes: readonly string[];
  /** Who finished in each place, keyed `${group}:${place}` (as for fillGroupPlaces). */
  entryByPlace: ReadonlyMap<string, string>;
  unitOf: (entryId: string) => string | null;
  /** Best-placed slots already seated: position -> group of their entry (counts for the layout rules). */
  bestGroups?: ReadonlyMap<number, string>;
}

export interface GroupPlaceUnitExchange {
  positions: BracketPositionData[];
  exchanges: { from: number; to: number }[];
}

type GroupRef = { type: 'GROUP_PLACE'; group: string; place: number };
const groupRef = (p: BracketPositionData): GroupRef | null => (p.sourceRef?.type === 'GROUP_PLACE' ? p.sourceRef : null);

const notWorse = (next: GroupLayoutIssues, base: GroupLayoutIssues): boolean =>
  next.seeding <= base.seeding && next.halves <= base.halves && next.firstRound <= base.firstRound && next.quarters <= base.quarters;

/**
 * Change of the bracket's same-unit cost (knockoutUnitCost) when the units on slots `a` and `b` trade places, read from those
 * two slots only: every other pair keeps its meeting round.
 */
export function unitSwapDelta(ledger: BracketUnits, a: number, unitA: string | null, b: number, unitB: string | null): number {
  if (unitA === unitB) return 0;
  return ledger.cost(unitB, a, b) + ledger.cost(unitA, b, a) - ledger.cost(unitA, a, b) - ledger.cost(unitB, b, a);
}

/**
 * Keeps units apart in a group-fed knockout at its first placement: swaps the placeholders of two slots holding the same place
 * (2nd, 3rd, ...) of different groups in the same half, so every "runner-up opposite its winner" rule still holds; winners
 * (place 1) never move. A swap is kept only when no layout counter (seeding, halves, first round, quarters) gets worse than
 * before and the same-unit cost drops; the best swap is taken each round until none helps. No-op once any group slot is filled.
 */
export function exchangeGroupPlacesForUnits(input: GroupPlaceUnitExchangeInput): GroupPlaceUnitExchange {
  const { size, groupCodes, entryByPlace, unitOf, bestGroups } = input;
  const unchanged = { positions: [...input.positions], exchanges: [] };
  if (input.positions.some((p) => groupRef(p) && p.entryId)) return unchanged;

  // Unit of the entry each slot will hold; a swap only moves the two units, so its cost change is read from those two slots.
  const unitAt = new Map<number, string | null>();
  for (const p of input.positions) {
    const ref = groupRef(p);
    const entryId = p.entryId ?? (ref ? entryByPlace.get(`${ref.group}:${ref.place}`) : undefined);
    unitAt.set(p.position, entryId ? unitOf(entryId) : null);
  }
  const ledger = new BracketUnits(size, unitAt);
  const swapDelta = (a: number, b: number) => unitSwapDelta(ledger, a, unitAt.get(a) ?? null, b, unitAt.get(b) ?? null);
  const base = groupLayoutIssues(input.positions, size, groupCodes, bestGroups);
  const movable = input.positions.filter((p) => (groupRef(p)?.place ?? 0) >= 2).map((p) => p.position);

  let layout = [...input.positions];
  const exchanges: { from: number; to: number }[] = [];
  for (let round = 0; round < movable.length * movable.length; round++) {
    let best: { layout: BracketPositionData[]; delta: number; from: number; to: number } | null = null;
    const at = new Map(layout.map((p) => [p.position, p]));
    for (let i = 0; i < movable.length; i++) {
      for (let j = i + 1; j < movable.length; j++) {
        const [a, b] = [at.get(movable[i] as number) as BracketPositionData, at.get(movable[j] as number) as BracketPositionData];
        const [ra, rb] = [groupRef(a) as GroupRef, groupRef(b) as GroupRef];
        if (ra.place !== rb.place || ra.group === rb.group || halfOf(a.position, size) !== halfOf(b.position, size)) continue;
        const delta = swapDelta(a.position, b.position);
        if (delta >= (best?.delta ?? 0)) continue;
        const next = layout.map((p) => (p.position === a.position ? { ...p, sourceRef: rb } : p.position === b.position ? { ...p, sourceRef: ra } : p));
        if (!notWorse(groupLayoutIssues(next, size, groupCodes, bestGroups), base)) continue;
        best = { layout: next, delta, from: a.position, to: b.position };
      }
    }
    if (!best) break;
    const [ua, ub] = [unitAt.get(best.from) ?? null, unitAt.get(best.to) ?? null];
    ledger.remove(best.from, ua);
    ledger.remove(best.to, ub);
    ledger.add(best.from, ub);
    ledger.add(best.to, ua);
    unitAt.set(best.from, ub);
    unitAt.set(best.to, ua);
    layout = best.layout;
    exchanges.push({ from: best.from, to: best.to });
  }
  return { positions: layout, exchanges };
}
