import { groupLayoutIssues, halfOf } from './bracket-regions.js';
import { allocateByePositions, allocateByesByQuarter } from './bye-allocation.js';
import { PLACE_SEARCH_NODE_CAP, searchGroupPlaces } from './group-place-search.js';
import { regionByeShares, regionRoom, splitsByQuarter } from './group-place-regions.js';
import type { Rng } from './seeded-random.js';
import { DrawParamsError, type BracketPositionData } from './types.js';

/** Bye allocation + search attempts per pass; each attempt may draw different BYE positions. */
const ATTEMPTS_PER_PASS = 36;
/** Attempts before this index give BYEs and best-placed slots to the winners first; later ones drop that only when a hard rule needs it. */
const WINNER_FIRST_ATTEMPTS = 12;
/** From this attempt on a best-placed slot may face a BYE (only shapes where the stricter layouts do not exist). */
const BYE_FACING_FROM = 22;
/** Nodes one attempt may spend (a bad BYE layout is abandoned early); PLACE_SEARCH_NODE_CAP bounds a whole pass. */
const ATTEMPT_NODE_CAP = 400;

export interface LayoutContext {
  size: number;
  byeCount: number;
  groupCodes: readonly string[];
  advancePerGroup: number;
  bestPlacedCount: number;
  winnerPosition: ReadonlyMap<string, number>;
  /** Winner positions, best seed first. */
  seedOrder: readonly number[];
  /** Winners already on the bracket. */
  placed: ReadonlyMap<number, BracketPositionData>;
  section: number;
  rng: Rng;
}

/** Quarter clash budgets to try: strict first (skipped when the fixed quarter counts already overbook a quarter), then the overflow upward. */
function quarterBudgets(ctx: LayoutContext): number[] {
  const { size, advancePerGroup: n, groupCodes } = ctx;
  const overflow = n >= 3 && size >= 8 ? regionRoom(size, [...ctx.winnerPosition.values()], n, 4).reduce((sum, r) => sum + Math.max(0, -r), 0) : 0;
  const budgets = overflow === 0 ? [0] : [];
  for (let k = Math.max(1, overflow), step = 1; k < groupCodes.length * n + step; k += step, step *= 2) budgets.push(k);
  return budgets;
}

/**
 * Seeded attempts: BYE layout (winners first, quarter-sized or half-balanced) -> reserved best slots -> backtracking search. Tries the
 * strict quarters first, then allows more quarter clashes only as far as needed. Returns the positions of a full bracket.
 */
export function layoutGroupPlaces(ctx: LayoutContext): { positions: Map<number, BracketPositionData>; relaxed: boolean } {
  const { size, byeCount, groupCodes, advancePerGroup, bestPlacedCount, winnerPosition, seedOrder, placed, section, rng } = ctx;
  const groupCount = groupCodes.length;
  const demand = { top: 0, bottom: 0 };
  for (const group of groupCodes) {
    const own = halfOf(winnerPosition.get(group) as number, size) === 1 ? 'top' : 'bottom';
    demand[own] += advancePerGroup >= 4 ? 2 : 1;
    demand[own === 'top' ? 'bottom' : 'top'] += Math.min(advancePerGroup - 1, 2);
  }
  const caps = { top: size / 2 - demand.top, bottom: size / 2 - demand.bottom };
  // Later attempts give only the top seeds a BYE (at least as many as the other matches cannot absorb).
  const byeOrder = (attempt: number): number[] => {
    if (attempt < WINNER_FIRST_ATTEMPTS) return [...seedOrder];
    const needed = Math.max(0, byeCount - (size / 2 - groupCount));
    return seedOrder.slice(0, needed + rng.int(groupCount - needed + 1));
  };
  const failedGroups = new Set<string>();
  const winners = new Set(seedOrder);

  for (const quarterBudget of quarterBudgets(ctx)) {
    let passNodes = PLACE_SEARCH_NODE_CAP;
    for (let attempt = 0; attempt < ATTEMPTS_PER_PASS && passNodes > 0; attempt++) {
      let byes: Set<number>;
      try {
        const base = { size, byeCount, seedOrder: byeOrder(attempt), occupied: new Set(placed.keys()), rng };
        // Even attempts size the BYEs per quarter (strict, 3+ places: the quarter counts are fixed) or per half; odd ones balance the halves.
        const regions = splitsByQuarter(size, quarterBudget, advancePerGroup) ? 4 : 2;
        const shares = regionByeShares(size, [...winners], advancePerGroup, bestPlacedCount, rng, regions) ?? undefined;
        byes = size >= 4 && attempt % 2 === 0 ? allocateByesByQuarter({ ...base, shares }) : allocateByePositions({ ...base, maxPerHalf: caps });
      } catch (error) {
        if (error instanceof DrawParamsError) continue;
        throw error;
      }
      const topByes = [...byes].filter((p) => halfOf(p, size) === 1).length;
      if (topByes > caps.top || byeCount - topByes > caps.bottom) continue;
      const winnerFirst = attempt < WINNER_FIRST_ATTEMPTS;
      if (winnerFirst && [...byes].filter((p) => winners.has(p % 2 === 1 ? p + 1 : p - 1)).length < Math.min(groupCount, byeCount)) continue;
      const budget = { nodes: Math.min(ATTEMPT_NODE_CAP, passNodes) };
      const found = searchGroupPlaces({
        size, groupCodes, advancePerGroup, bestPlacedCount, winnerPosition, blocked: new Set([...placed.keys(), ...byes]),
        byePositions: byes, quarterBudget, winnerFirst, allowByeFacing: attempt >= BYE_FACING_FROM, rng, budget, failedGroups,
      });
      passNodes -= Math.min(ATTEMPT_NODE_CAP, passNodes) - Math.max(0, budget.nodes);
      if (found === null) continue;

      const candidate = new Map(placed);
      const put = (position: number, data: Omit<BracketPositionData, 'section' | 'position'>) => candidate.set(position, { section, position, ...data });
      for (const position of byes) put(position, { source: 'BYE' });
      for (const [key, position] of found.groupSlots) {
        const [group, placeText] = key.split('|') as [string, string];
        put(position, { source: 'GROUP_PLACE', sourceRef: { type: 'GROUP_PLACE', group, place: Number(placeText) } });
      }
      found.bestPositions.forEach((position, i) =>
        put(position, { source: 'BEST_PLACED', sourceRef: { type: 'BEST_PLACED', place: advancePerGroup + 1, index: i + 1 } }),
      );
      const issues = groupLayoutIssues([...candidate.values()], size, groupCodes);
      if (issues.seeding === 0 && issues.halves === 0 && (groupCount < 2 || issues.firstRound === 0) && issues.quarters <= quarterBudget) {
        return { positions: candidate, relaxed: issues.quarters > 0 };
      }
    }
  }
  const named = failedGroups.size > 0 ? `group ${[...failedGroups].sort().slice(0, 4).join(', ')}` : 'the best-placed slots';
  throw new DrawParamsError(
    'CANNOT_PLACE',
    `No valid knockout layout: no free slot for ${named} (${advancePerGroup} places, ${bestPlacedCount} best-placed slots)`,
    { groups: [...failedGroups].sort(), advancePerGroup, bestPlacedCount },
  );
}
