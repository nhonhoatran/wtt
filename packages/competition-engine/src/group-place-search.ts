import { partnerPosition } from './bracket-size.js';
import { halfOf, quarterOf } from './bracket-regions.js';
import { chooseBestPositions, halfOfPlace, splitsByQuarter } from './group-place-regions.js';
import type { Rng } from './seeded-random.js';


/** Node cap of one placement search pass (shared by its attempts). */
export const PLACE_SEARCH_NODE_CAP = 50_000;

export interface PlaceSearchInput {
  size: number;
  groupCodes: readonly string[];
  /** Places per group (1..4); the winners are already on the bracket. */
  advancePerGroup: number;
  bestPlacedCount: number;
  winnerPosition: ReadonlyMap<string, number>;
  /** Positions already taken: winners and BYEs. */
  blocked: ReadonlySet<number>;
  byePositions: ReadonlySet<number>;
  /** Quarter clashes allowed (a group's second slot in one quarter counts one); 0 keeps every group's slots in distinct quarters. */
  quarterBudget: number;
  /** Reserve best-placed slots facing the winners first. */
  winnerFirst: boolean;
  /** Last resort: a best-placed slot may face a BYE even when BYEs do not outnumber the group slots. */
  allowByeFacing: boolean;
  rng: Rng;
  /** Mutable node budget; the search gives up when it runs out. */
  budget: { nodes: number };
  /** Receives the groups that ran out of positions, for error messages. */
  failedGroups?: Set<string>;
}

export interface PlaceSearchResult {
  /** `${group}|${place}` -> position, places 2..advancePerGroup. */
  groupSlots: Map<string, number>;
  /** Positions of the best-placed slots, ascending (index = order + 1). */
  bestPositions: number[];
}

interface Slot {
  group: string;
  gi: number;
  place: number;
  candidates: number[];
}

/** Seeded backtracking (smallest domain first, domains shrink down the tree); null when no layout exists or the budget ran out. */
export function searchGroupPlaces(input: PlaceSearchInput): PlaceSearchResult | null {
  const { size, groupCodes, advancePerGroup: n, winnerPosition, blocked, quarterBudget, rng, budget } = input;
  const free = Array.from({ length: size }, (_, i) => i + 1).filter((p) => !blocked.has(p));
  const byQuarter = splitsByQuarter(size, quarterBudget, n);
  const best = chooseBestPositions({ ...input, byQuarter }, free);
  if (best === null) return null;

  const multi = groupCodes.length > 1;
  const useQuarters = size >= 8;
  const groupAt = new Int16Array(size + 2).fill(-1);
  const quarterCount = new Int16Array(groupCodes.length * 5);
  const oppositeOfBest = new Uint8Array(groupCodes.length);
  let clashes = 0;
  const claim = (gi: number, p: number): void => {
    groupAt[p] = gi;
    if (useQuarters && ++quarterCount[gi * 5 + quarterOf(p, size)]! > 1) clashes++;
  };
  const release = (gi: number, p: number): void => {
    groupAt[p] = -1;
    if (useQuarters && --quarterCount[gi * 5 + quarterOf(p, size)]! >= 1) clashes--;
  };
  groupCodes.forEach((g, gi) => claim(gi, winnerPosition.get(g) as number));
  for (const b of best) {
    const opponent = groupAt[partnerPosition(b)] as number;
    if (opponent >= 0) oppositeOfBest[opponent] = 1;
  }

  const open = free.filter((p) => !best.has(p));
  const slots: Slot[] = groupCodes.flatMap((group, gi) =>
    Array.from({ length: n - 1 }, (_, i) => {
      const half = halfOfPlace(halfOf(winnerPosition.get(group) as number, size), i + 2);
      return { group, gi, place: i + 2, candidates: open.filter((p) => halfOf(p, size) === half) };
    }),
  );
  const result = new Map<string, number>();

  /** 0 = free to take, 1 = takes a quarter clash, -1 = not allowed. */
  const verdict = (slot: Slot, p: number): number => {
    if (groupAt[p]! >= 0) return -1;
    const partner = partnerPosition(p);
    if (multi && groupAt[partner] === slot.gi) return -1;
    if (best.has(partner) && oppositeOfBest[slot.gi]) return -1;
    if (useQuarters && quarterCount[slot.gi * 5 + quarterOf(p, size)]! > 0) return clashes < quarterBudget ? 1 : -1;
    return 0;
  };

  const solve = (remaining: Slot[]): boolean => {
    if (remaining.length === 0) return true;
    let pick = -1;
    let pickDomain: number[] = [];
    const narrowed: Slot[] = [];
    for (const slot of remaining) {
      const domain = slot.candidates.filter((p) => verdict(slot, p) >= 0);
      if (domain.length === 0) {
        input.failedGroups?.add(slot.group);
        return false;
      }
      narrowed.push({ ...slot, candidates: domain });
      if (pick < 0 || domain.length < pickDomain.length) {
        pick = narrowed.length - 1;
        pickDomain = domain;
      }
    }
    const slot = narrowed[pick] as Slot;
    const rest = narrowed.filter((_, i) => i !== pick);
    const ordered = rng.shuffle(pickDomain);
    if (quarterBudget > 0) ordered.sort((a, b) => verdict(slot, a) - verdict(slot, b));
    for (const p of ordered) {
      if (--budget.nodes < 0) return false;
      const facesBest = best.has(partnerPosition(p));
      claim(slot.gi, p);
      if (facesBest) oppositeOfBest[slot.gi] = 1;
      result.set(`${slot.group}|${slot.place}`, p);
      if (solve(rest)) return true;
      release(slot.gi, p);
      if (facesBest) oppositeOfBest[slot.gi] = 0;
      result.delete(`${slot.group}|${slot.place}`);
      if (budget.nodes < 0) return false;
    }
    return false;
  };

  if (!solve(slots)) return null;
  return { groupSlots: result, bestPositions: [...best].sort((a, b) => a - b) };
}
