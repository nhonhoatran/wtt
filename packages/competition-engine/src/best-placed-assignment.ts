import { firstRoundPartner, groupLayoutIssues } from './bracket-regions.js';
import { isBestSlot, slotContext, slotCost, weighted, type SlotContext } from './best-placed-slot-cost.js';
import { minCostAssignment } from './min-cost-assignment.js';
import type { Rng } from './seeded-random.js';
import { DrawParamsError, type BracketPositionData } from './types.js';

export interface BestPlacedAssignmentInput {
  positions: readonly BracketPositionData[];
  size: number;
  groupCodes: readonly string[];
  /** Selected entries, best first. Each must come from a different group. */
  entries: readonly { entryId: string; group: string }[];
  rng: Rng;
  /** True only when no group slot of the draw holds an entry yet. */
  allowExchange: boolean;
}
export interface BestPlacedAssignment {
  positions: BracketPositionData[];
  exchanges: { from: number; to: number }[];
  firstRoundClashes: number;
  separationKept: boolean;
}

type Entry = { entryId: string; group: string };
type Assigned = Map<number, Entry>;
const placeOf = (p: BracketPositionData): number => (p.sourceRef?.type === 'BEST_PLACED' ? p.sourceRef.place : 0);
const isUnfilledGroupSlot = (p: BracketPositionData): boolean => p.sourceRef?.type === 'GROUP_PLACE' && p.source === 'GROUP_PLACE' && !p.entryId;

function totals(ctx: SlotContext, positions: readonly BracketPositionData[], assigned: Assigned) {
  const place = new Map(positions.map((p) => [p.position, placeOf(p)]));
  const sum = { clashes: 0, halves: 0, quarters: 0 };
  for (const [position, entry] of assigned) {
    const cost = slotCost(ctx, entry.group, position, place.get(position) as number);
    sum.clashes += cost.clash;
    sum.halves += cost.halves;
    sum.quarters += cost.quarters;
  }
  return sum;
}

/** Exact minimum-cost fill (Hungarian); equal-cost optima follow the order of `entries`. */
function solve(positions: readonly BracketPositionData[], ctx: SlotContext, entries: readonly Entry[]): Assigned {
  const slots = positions.filter(isBestSlot).sort((a, b) => a.position - b.position);
  const cost = entries.map((e) => slots.map((s) => weighted(slotCost(ctx, e.group, s.position, placeOf(s)))));
  return new Map(minCostAssignment(cost).map((col, row) => [(slots[col] as BracketPositionData).position, entries[row] as Entry]));
}

function fill(positions: readonly BracketPositionData[], assigned: Assigned): BracketPositionData[] {
  return positions.map((p) => {
    const entry = assigned.get(p.position);
    return entry ? { ...p, source: 'ENTRY' as const, entryId: entry.entryId } : { ...p };
  });
}

/** `at` taking over the placeholder of `from`; no entry id is carried over. */
const placeholder = (at: BracketPositionData, from: BracketPositionData): BracketPositionData => ({
  section: at.section,
  position: at.position,
  source: from.source,
  ...(from.sourceRef && { sourceRef: from.sourceRef }),
});

const swapped = (positions: readonly BracketPositionData[], a: BracketPositionData, b: BracketPositionData): BracketPositionData[] =>
  positions.map((p) => (p.position === a.position ? placeholder(p, b) : p.position === b.position ? placeholder(p, a) : p));

interface Candidate {
  from: number;
  to: number;
  positions: BracketPositionData[];
  assigned: Assigned;
  key: [number, number];
}

/**
 * Swaps that could fix the clash of best slot `slot`: the slot with an unfilled group slot of the same kind (bye-facing with
 * bye-facing), or the clashing partner with an unfilled group slot of the same place (tier). Only clash-free, rule-keeping ones return.
 */
function exchangeCandidates(input: BestPlacedAssignmentInput, slot: BracketPositionData, assigned: Assigned): Candidate[] {
  const { positions, size, groupCodes } = input;
  const byPosition = new Map(positions.map((p) => [p.position, p]));
  const facesBye = (position: number) => byPosition.get(firstRoundPartner(position))?.source === 'BYE';
  const partner = byPosition.get(firstRoundPartner(slot.position));
  const groupSlots = positions.filter(isUnfilledGroupSlot);

  const pairs: [BracketPositionData, BracketPositionData][] = groupSlots.filter((t) => facesBye(t.position) === facesBye(slot.position)).map((t) => [slot, t]);
  if (partner && isUnfilledGroupSlot(partner) && partner.sourceRef?.type === 'GROUP_PLACE') {
    const { place, group } = partner.sourceRef;
    for (const t of groupSlots) {
      if (t.sourceRef?.type === 'GROUP_PLACE' && t.sourceRef.place === place && t.sourceRef.group !== group && !facesBye(t.position)) pairs.push([partner, t]);
    }
  }
  const out: Candidate[] = [];
  for (const [a, b] of pairs) {
    const next = swapped(positions, a, b);
    const moved: Assigned = new Map([...assigned].map(([position, e]) => [a === slot && position === a.position ? b.position : position, e]));
    const sum = totals(slotContext(next, size, groupCodes.length), next, moved);
    if (sum.clashes > 0) continue;
    const bestGroups = new Map([...moved].map(([position, e]) => [position, e.group]));
    const withBest = groupLayoutIssues(next, size, groupCodes, bestGroups);
    if (withBest.seeding > 0 || withBest.firstRound > 0 || groupLayoutIssues(next, size, groupCodes).halves > 0) continue;
    out.push({ from: a.position, to: b.position, positions: next, assigned: moved, key: [withBest.halves, sum.quarters] });
  }
  return out;
}

/**
 * Puts the selected best-placed entries into the reserved BEST_PLACED slots at minimum cost (rematch, then wrong half for the
 * entry's own group, then quarter sharing). When a clash remains and `allowExchange`, one swap of placeholders is tried from a
 * clashing slot; it is accepted only when it leaves 0 clashes and seeding/firstRound at 0 and the group slots' halves at 0; the
 * candidate with the fewest best-entry half issues, then quarter sharing, wins. Otherwise the clash is reported.
 */
export function assignBestPlaced(input: BestPlacedAssignmentInput): BestPlacedAssignment {
  const { positions, size, groupCodes, entries, rng, allowExchange } = input;
  const slotCount = positions.filter(isBestSlot).length;
  if (slotCount !== entries.length) {
    throw new DrawParamsError('INVALID_PLACEHOLDER_FILL', `${slotCount} best-placed slots but ${entries.length} entries`);
  }
  if (new Set(entries.map((e) => e.entryId)).size !== entries.length || new Set(entries.map((e) => e.group)).size !== entries.length) {
    throw new DrawParamsError('INVALID_PLACEHOLDER_FILL', 'Best-placed entries must be distinct and come from distinct groups');
  }
  const ctx = slotContext(positions, size, groupCodes.length);
  let layout: readonly BracketPositionData[] = positions;
  let assigned = solve(positions, ctx, rng.shuffle(entries));
  if (assigned.size !== entries.length) throw new DrawParamsError('INVALID_PLACEHOLDER_FILL', 'No full best-placed fill found');
  const exchanges: { from: number; to: number }[] = [];

  const clashing = positions.filter((p) => assigned.has(p.position) && slotCost(ctx, (assigned.get(p.position) as Entry).group, p.position, placeOf(p)).clash > 0);
  if (allowExchange && clashing.length > 0) {
    const winner = clashing
      .flatMap((slot) => exchangeCandidates(input, slot, assigned))
      .reduce<Candidate | null>((acc, c) => (acc === null || c.key[0] < acc.key[0] || (c.key[0] === acc.key[0] && c.key[1] < acc.key[1]) ? c : acc), null);
    if (winner) {
      layout = winner.positions;
      assigned = winner.assigned;
      exchanges.push({ from: winner.from, to: winner.to });
    }
  }
  const sum = totals(slotContext(layout, size, groupCodes.length), layout, assigned);
  return { positions: fill(layout, assigned), exchanges, firstRoundClashes: sum.clashes, separationKept: sum.quarters === 0 };
}
