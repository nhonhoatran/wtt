import { bracketSize } from './bracket-size.js';
import { allocateByePositions } from './bye-allocation.js';
import { deriveMatches } from './derive-matches.js';
import { layoutGroupPlaces } from './group-places-layout.js';
import { seedPositions } from './seed-positions.js';
import type { Rng } from './seeded-random.js';
import { DrawParamsError, type BracketPositionData, type KnockoutDraw } from './types.js';

export interface GroupPlacementParams {
  /** Group codes in table order (A, B, ...); group winners are seeded in this order. */
  groupCodes: readonly string[];
  /** Places per group that advance, 1..4. */
  advancePerGroup: number;
  /** Slots reserved for the best next-place finishers (place advancePerGroup + 1), 0..groups - 1. */
  bestPlacedCount?: number;
  rng: Rng;
  scopeKey?: string;
  section?: number;
}

export interface GroupKnockoutDraw extends KnockoutDraw {
  /** Some group has two slots in one quarter (quarter separation could not be kept for every group). */
  relaxed: boolean;
}

/** Redraws of the winner seeds when 3 places would overbook a half (a partial seed tier can land lopsided). */
const WINNER_REDRAWS = 200;

type Placed = Map<number, BracketPositionData>;

/** 3 places: 2nd and 3rd of a group fill the half opposite its winner, so the winners must be spread nearly evenly over the halves. */
function halvesFit(winnerSlots: ReadonlyMap<number, number>, size: number, byeCount: number): boolean {
  const top = [...winnerSlots.values()].filter((p) => p <= size / 2).length;
  const bottom = winnerSlots.size - top;
  // Each half holds its own winners and the 2nd/3rd of the other half's groups; its BYEs fit the room left, at most one per match.
  const room = (demand: number) => Math.min(size / 2 - demand, size / 4);
  return top + 2 * bottom <= size / 2 && bottom + 2 * top <= size / 2 && room(top + 2 * bottom) + room(bottom + 2 * top) >= byeCount;
}

/**
 * Builds the main knockout from group places. Winners take the seed slots. 1st and 4th of a group share a half, 2nd and 3rd
 * take the other (as seeds 1/4 vs 2/3); quarters are kept apart when the bracket allows, and one group never meets itself
 * in the first round. Best-placed slots (group unknown yet) are reserved facing the winners first. One or two places
 * without best-placed slots keep the original draw exactly (replay of stored seeds).
 */
export function placeGroupsInKnockout(params: GroupPlacementParams): GroupKnockoutDraw {
  const { groupCodes, advancePerGroup, bestPlacedCount = 0, rng, scopeKey = 'S1', section = 1 } = params;
  if (!Number.isInteger(advancePerGroup) || advancePerGroup < 1 || advancePerGroup > 4) {
    throw new DrawParamsError('INVALID_PARAMS', `advancePerGroup must be 1 to 4, got ${advancePerGroup}`);
  }
  const groupCount = groupCodes.length;
  const maxBest = Math.max(0, groupCount - 1);
  if (!Number.isInteger(bestPlacedCount) || bestPlacedCount < 0 || bestPlacedCount > maxBest) {
    throw new DrawParamsError('INVALID_PARAMS', `bestPlacedCount must be 0 to ${maxBest}, got ${bestPlacedCount}`);
  }
  const total = groupCount * advancePerGroup + bestPlacedCount;
  if (total < 2) throw new DrawParamsError('NOT_ENOUGH_ENTRIES', 'At least 2 qualifiers are needed for a knockout');
  const size = bracketSize(total);
  const byeCount = size - total;

  const place = (map: Placed, position: number, data: Omit<BracketPositionData, 'section' | 'position'>) =>
    map.set(position, { section, position, ...data });
  const finish = (map: Placed, relaxed: boolean): GroupKnockoutDraw => {
    const positions = [...map.values()].sort((a, b) => a.position - b.position);
    return { size, byeCount, positions, relaxed, ...deriveMatches({ positions, size, scopeKey, section }) };
  };

  const placed: Placed = new Map();
  let winnerSlots = seedPositions(size, groupCount, rng);
  if (advancePerGroup === 3) {
    for (let redraw = 0; redraw < WINNER_REDRAWS && !halvesFit(winnerSlots, size, byeCount); redraw++) winnerSlots = seedPositions(size, groupCount, rng);
  }
  const winnerPosition = new Map<string, number>();
  const seedOrder: number[] = [];
  groupCodes.forEach((group, i) => {
    const position = winnerSlots.get(i + 1) as number;
    winnerPosition.set(group, position);
    seedOrder.push(position);
    place(placed, position, { source: 'GROUP_PLACE', sourceRef: { type: 'GROUP_PLACE', group, place: 1 } });
  });

  if (advancePerGroup <= 2 && bestPlacedCount === 0) {
    const byes = allocateByePositions({
      size, byeCount, seedOrder, occupied: new Set(placed.keys()), rng,
      ...(advancePerGroup === 2 ? { maxPerHalf: byeCount / 2 } : {}),
    });
    for (const position of byes) place(placed, position, { source: 'BYE' });
    if (advancePerGroup === 2) {
      const half = size / 2;
      for (const group of groupCodes) {
        const oppositeIsTop = (winnerPosition.get(group) as number) > half;
        const open = Array.from({ length: half }, (_, i) => i + 1 + (oppositeIsTop ? 0 : half)).filter((p) => !placed.has(p));
        if (open.length === 0) {
          throw new DrawParamsError('CANNOT_PLACE', `No free slot opposite the winner of group ${group}`, { groups: [group], advancePerGroup, bestPlacedCount });
        }
        place(placed, open[rng.int(open.length)] as number, {
          source: 'GROUP_PLACE',
          sourceRef: { type: 'GROUP_PLACE', group, place: 2 },
        });
      }
    }
    return finish(placed, false);
  }

  const layout = layoutGroupPlaces({ size, byeCount, groupCodes, advancePerGroup, bestPlacedCount, winnerPosition, seedOrder, placed, section, rng });
  return finish(layout.positions, layout.relaxed);
}
