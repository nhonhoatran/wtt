import { partnerPosition } from './bracket-size.js';
import { halfOf, quarterOf } from './bracket-regions.js';
import type { Rng } from './seeded-random.js';

/** Half a place must stand in: 2nd and 3rd opposite the winner, 4th with the winner. */
export function halfOfPlace(winnerHalf: 1 | 2, place: number): 1 | 2 {
  return place === 4 ? winnerHalf : winnerHalf === 1 ? 2 : 1;
}

/**
 * Quarter counts are fixed from 3 places on (2nd and 3rd fill both quarters of the other half, 4th the other quarter of the
 * winner's half), so BYEs and best-placed slots can be sized per quarter: strict passes (no quarter clash) work by quarter then.
 */
export function splitsByQuarter(size: number, quarterBudget: number, advancePerGroup: number): boolean {
  return quarterBudget === 0 && size >= 8 && advancePerGroup >= 3;
}

/** Group slots (winners excluded) each region must hold: 2 halves, or 4 quarters when `byQuarter` (places >= 3 only). */
export function groupSlotDemand(size: number, winners: Iterable<number>, n: number, byQuarter: boolean): number[] {
  const demand = byQuarter ? [0, 0, 0, 0] : [0, 0];
  const add = (index: number, count: number) => void (demand[index] = (demand[index] ?? 0) + count);
  for (const w of winners) {
    const half = halfOf(w, size);
    if (!byQuarter) {
      add(half === 1 ? 1 : 0, Math.min(n - 1, 2));
      add(half - 1, n >= 4 ? 1 : 0);
      continue;
    }
    const q = quarterOf(w, size);
    for (const other of half === 1 ? [2, 3] : [0, 1]) add(other, n >= 3 ? 1 : 0);
    if (n >= 4) add((q % 2 === 1 ? q + 1 : q - 1) - 1, 1);
  }
  return demand;
}

const regionOfPosition = (p: number, size: number, regions: 2 | 4) => (regions === 4 ? quarterOf(p, size) : halfOf(p, size)) - 1;

/** Free positions each region (2 halves or 4 quarters) keeps after its seeds and group slots (negative: overbooked). */
export function regionRoom(size: number, winners: readonly number[], n: number, regions: 2 | 4): number[] {
  const demand = groupSlotDemand(size, winners, n, regions === 4);
  return demand.map((d, r) => size / regions - winners.filter((w) => regionOfPosition(w, size, regions) === r).length - d);
}

/**
 * BYEs per region leaving room for exactly the group slots plus a share of the best-placed ones. A region never gets more BYEs
 * than matches, nor than group slots (a BYE faces a group slot) unless best slots must face BYEs, and keeps one BYE per seed
 * while some region can still spare room. Null when a region is overbooked or the best slots do not fit.
 */
export function regionByeShares(size: number, winners: readonly number[], n: number, bestPlacedCount: number, rng: Rng, regions: 2 | 4): number[] | null {
  if (size < 2 * regions) return null;
  const room = regionRoom(size, winners, n, regions);
  if (room.some((r) => r < 0)) return null;
  const all = room.map((_, r) => r);
  const seeds = all.map((r) => winners.filter((w) => regionOfPosition(w, size, regions) === r).length);
  const matches = size / (2 * regions);
  let best = room.map((r) => Math.max(0, r - matches, 2 * r - size / regions));
  if (best.reduce((a, b) => a + b, 0) > bestPlacedCount) best = room.map((r) => Math.max(0, r - matches));
  let left = bestPlacedCount - best.reduce((a, b) => a + b, 0);
  if (left < 0) return null;
  const halfOfRegion = (r: number) => (regions === 4 ? (r < 2 ? 0 : 1) : r);
  // A best slot faces a slot of another group, no group twice: a half takes no more best slots than groups with slots in it.
  const groupsIn = (r: number) => (n >= 4 ? winners.length : winners.filter((w) => halfOf(w, size) - 1 !== halfOfRegion(r)).length);
  const halfLoad = (r: number) => all.filter((o) => halfOfRegion(o) === halfOfRegion(r)).reduce((sum, o) => sum + (best[o] as number), 0);
  while (left-- > 0) {
    const open = all.filter((r) => (best[r] as number) < (room[r] as number));
    if (open.length === 0) return null;
    const apart = open.filter((r) => halfLoad(r) < groupsIn(r));
    const spare = (apart.length > 0 ? apart : open).filter((r) => (room[r] as number) - (best[r] as number) > (seeds[r] as number));
    const choices = spare.length > 0 ? spare : apart.length > 0 ? apart : open;
    const r = choices[rng.int(choices.length)] as number;
    best[r] = (best[r] as number) + 1;
  }
  return room.map((r, i) => r - (best[i] as number));
}

export interface BestChoice {
  size: number;
  groupCodes: readonly string[];
  advancePerGroup: number;
  bestPlacedCount: number;
  winnerPosition: ReadonlyMap<string, number>;
  byePositions: ReadonlySet<number>;
  byQuarter: boolean;
  winnerFirst: boolean;
  allowByeFacing: boolean;
  rng: Rng;
}

/**
 * Reserves the best-placed positions: BYE partners only when BYEs outnumber the group slots, then positions facing a winner
 * without BYE (seed order), then the rest. Per-region quotas leave every half (or quarter) exactly the slots its group places need.
 */
export function chooseBestPositions(input: BestChoice, free: readonly number[]): Set<number> | null {
  const { size, groupCodes, advancePerGroup: n, bestPlacedCount: m, winnerPosition, byePositions, byQuarter, rng } = input;
  const regionOf = (p: number) => (byQuarter ? quarterOf(p, size) : halfOf(p, size)) - 1;
  const quota = groupSlotDemand(size, winnerPosition.values(), n, byQuarter).map((d) => -d);
  for (const p of free) quota[regionOf(p)] = (quota[regionOf(p)] as number) + 1;
  if (quota.some((q) => q < 0) || quota.reduce((a, b) => a + b, 0) !== m) return null;

  const freeSet = new Set(free);
  const byePartners = new Set([...byePositions].map(partnerPosition).filter((p) => freeSet.has(p)));
  const picked = new Set<number>();
  const tryPick = (p: number): void => {
    const r = regionOf(p);
    if ((quota[r] as number) > 0 && !picked.has(p)) {
      picked.add(p);
      quota[r] = (quota[r] as number) - 1;
    }
  };
  // A region whose BYEs outnumber its group slots must give the surplus BYE partners to best slots.
  const slotDemand = groupSlotDemand(size, winnerPosition.values(), n, byQuarter);
  const partners = rng.shuffle([...byePartners]);
  const forcedLeft = slotDemand.map((d, r) => Math.max(0, partners.filter((p) => regionOf(p) === r).length - d));
  for (const p of partners) {
    const r = regionOf(p);
    if ((forcedLeft[r] as number) > 0) {
      tryPick(p);
      forcedLeft[r] = (forcedLeft[r] as number) - 1;
    }
  }
  if (forcedLeft.some((f) => f > 0) || picked.size > m) return null;
  for (const g of input.winnerFirst ? groupCodes : []) {
    const facing = partnerPosition(winnerPosition.get(g) as number);
    if (picked.size < m && freeSet.has(facing)) tryPick(facing);
  }
  const rest = rng.shuffle(free.filter((p) => !byePartners.has(p)));
  if (input.allowByeFacing) rest.push(...rng.shuffle([...byePartners]));
  for (const p of rest) if (picked.size < m && !picked.has(partnerPosition(p))) tryPick(p);
  for (const p of rest) if (picked.size < m) tryPick(p);
  return picked.size === m ? picked : null;
}
