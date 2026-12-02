import { partnerPosition } from './bracket-size.js';
import type { Rng } from './seeded-random.js';
import { DrawParamsError } from './types.js';

export interface ByeAllocationParams {
  size: number;
  byeCount: number;
  /** Positions of the seeds, best seed first; their round-1 opponents receive the BYEs first. */
  seedOrder: readonly number[];
  occupied: ReadonlySet<number>;
  rng: Rng;
  /** Caps BYEs per half so each half keeps room for forced placements (group places): one number for both halves, or one per half. */
  maxPerHalf?: number | { top: number; bottom: number };
}

/** Never produces BYE vs BYE: at most one BYE per round-1 match, and never next to an occupied slot's BYE. */
export function allocateByePositions(params: ByeAllocationParams): Set<number> {
  const { size, byeCount, seedOrder, occupied, rng, maxPerHalf = Infinity } = params;
  const half = size / 2;
  const byes = new Set<number>();
  const taken = (position: number) => occupied.has(position) || byes.has(position);
  const capOf = (top: boolean) => (typeof maxPerHalf === 'number' ? maxPerHalf : top ? maxPerHalf.top : maxPerHalf.bottom);
  const countIn = (top: boolean) => [...byes].filter((p) => (p <= half) === top).length;

  for (const seedPosition of seedOrder) {
    if (byes.size >= byeCount) break;
    const partner = partnerPosition(seedPosition);
    if (!taken(partner) && countIn(partner <= half) < capOf(partner <= half)) byes.add(partner);
  }

  if (byes.size < byeCount) {
    const open: number[] = [];
    for (let start = 1; start < size; start += 2) {
      if (!taken(start) && !taken(start + 1)) open.push(start);
    }
    const topMatches = rng.shuffle(open.filter((p) => p <= half));
    const bottomMatches = rng.shuffle(open.filter((p) => p > half));
    while (byes.size < byeCount) {
      const sides = countIn(true) <= countIn(false) ? [true, false] : [false, true];
      const top = sides.find((isTop) => countIn(isTop) < capOf(isTop) && (isTop ? topMatches : bottomMatches).length > 0);
      if (top === undefined) {
        throw new DrawParamsError('CANNOT_PLACE', `Cannot place ${byeCount} BYEs in a bracket of ${size}`);
      }
      const start = (top ? topMatches : bottomMatches).pop() as number;
      byes.add(rng.int(2) === 0 ? start : start + 1);
    }
  }
  return byes;
}

/**
 * Spreads the BYEs evenly over the four quarters (the extra ones to random quarters), the quarter's seeds first.
 * Lets a quarter keep room for one slot of every group. `shares` (BYEs per quarter, summing to byeCount) overrides the even split.
 * Needs size >= 8; throws CANNOT_PLACE when a quarter has too few free matches.
 */
export function allocateByesByQuarter(params: Omit<ByeAllocationParams, 'maxPerHalf'> & { shares?: readonly number[] }): Set<number> {
  const { size, byeCount, seedOrder, occupied, rng, shares } = params;
  const regions = shares?.length ?? 4; // 2 shares split by halves instead
  const quarterSize = size / regions;
  const extra = new Set(rng.shuffle(Array.from({ length: regions }, (_, i) => i)).slice(0, byeCount % regions));
  const byes = new Set<number>();
  for (let q = 0; q < regions; q++) {
    const from = q * quarterSize + 1;
    const to = from + quarterSize - 1;
    const closed = new Set(occupied);
    for (let p = 1; p <= size; p++) if (p < from || p > to) closed.add(p);
    const share = shares?.[q] ?? Math.floor(byeCount / regions) + (extra.has(q) ? 1 : 0);
    const seeds = seedOrder.filter((p) => p >= from && p <= to);
    for (const position of allocateByePositions({ size, byeCount: share, seedOrder: seeds, occupied: closed, rng })) byes.add(position);
  }
  return byes;
}
