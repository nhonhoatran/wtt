import { partnerPosition, roundCountForSize } from './bracket-size.js';
import type { Rng } from './seeded-random.js';
import type { BracketPositionData, DrawEntry } from './types.js';
import type { SpreadItem } from './unit-spread.js';

/** Round (1 = first) in which slots p and q of one bracket can first meet. */
export function meetRound(p: number, q: number): number {
  return 32 - Math.clz32((p - 1) ^ (q - 1));
}

/** Same-unit pairs in a bracket: position -> unit, weighted 4^(rounds - meeting round) so early meetings dominate. */
export class BracketUnits {
  private readonly rounds: number;
  private readonly members = new Map<string, Set<number>>();

  constructor(size: number, placed: Iterable<[number, string | null]> = []) {
    this.rounds = roundCountForSize(size);
    for (const [position, unit] of placed) this.add(position, unit);
  }

  weight(p: number, q: number): number {
    return 4 ** (this.rounds - meetRound(p, q));
  }

  /** Cost of `unit` standing on `slot` against the placed members of that unit, ignoring `skip`. */
  cost(unit: string | null, slot: number, skip?: number): number {
    if (!unit) return 0;
    let total = 0;
    for (const q of this.members.get(unit) ?? []) if (q !== slot && q !== skip) total += this.weight(slot, q);
    return total;
  }

  add(position: number, unit: string | null): void {
    if (!unit) return;
    const set = this.members.get(unit) ?? new Set<number>();
    set.add(position);
    this.members.set(unit, set);
  }

  remove(position: number, unit: string | null): void {
    if (unit) this.members.get(unit)?.delete(position);
  }
}

/** Swap passes are capped so the search always ends; each accepted swap lowers an integer cost, so it converges far earlier. */
const MAX_REPAIR_PASSES = 500;

/**
 * Puts `items` onto `slots` (one each) so same-unit entries meet as late as possible given the `placed` ones.
 * Greedy (largest unit first, rng on ties) then pairwise swaps while the total cost drops. Returns the slot of each item.
 */
export function spreadInBracket(params: {
  items: readonly SpreadItem[];
  slots: readonly number[];
  placed: Iterable<[number, string | null]>;
  size: number;
  rng: Rng;
}): number[] {
  const { items, slots, size, rng } = params;
  if (slots.length !== items.length) throw new Error('spreadInBracket needs one slot per item');
  const ledger = new BracketUnits(size, params.placed);
  const unitSize = new Map<string, number>();
  for (const item of items) if (item.unit) unitSize.set(item.unit, (unitSize.get(item.unit) ?? 0) + 1);
  const sizeOf = (item: SpreadItem) => (item.unit ? (unitSize.get(item.unit) as number) : 0);
  const order = rng.shuffle(items.map((_, i) => i)).sort((x, y) => sizeOf(items[y] as SpreadItem) - sizeOf(items[x] as SpreadItem));

  const open = new Set(slots);
  const slotOf: number[] = new Array(items.length).fill(0);
  for (const index of order) {
    const item = items[index] as SpreadItem;
    const candidates = [...open].sort((a, b) => a - b);
    const costs = candidates.map((slot) => ledger.cost(item.unit, slot));
    const best = Math.min(...costs);
    const ties = candidates.filter((_, i) => costs[i] === best);
    const slot = ties.length === 1 ? (ties[0] as number) : (ties[rng.int(ties.length)] as number);
    slotOf[index] = slot;
    open.delete(slot);
    ledger.add(slot, item.unit);
  }

  for (let pass = 0, improved = true; improved && pass < MAX_REPAIR_PASSES; pass++) {
    improved = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const [a, b] = [items[i] as SpreadItem, items[j] as SpreadItem];
        if (a.unit === b.unit) continue;
        const [sa, sb] = [slotOf[i] as number, slotOf[j] as number];
        const gain = ledger.cost(a.unit, sa) - ledger.cost(a.unit, sb, sa) + ledger.cost(b.unit, sb) - ledger.cost(b.unit, sa, sb);
        if (gain <= 0) continue;
        ledger.remove(sa, a.unit);
        ledger.remove(sb, b.unit);
        ledger.add(sb, a.unit);
        ledger.add(sa, b.unit);
        [slotOf[i], slotOf[j]] = [sb, sa];
        improved = true;
      }
    }
  }
  return slotOf;
}

/** Seed tiers 3-4, 5-8, 9-16, ... (by seed number); seeds 1 and 2 have fixed slots. */
const tierOf = (seed: number): number => (seed <= 2 ? 0 : Math.ceil(Math.log2(seed)));

/**
 * Redraws each seed tier from 3-4 on over the slots its unpinned seeds hold, keeping units apart from the seeds already
 * settled (1, 2, the pinned ones and earlier tiers). Seeds 1-2 and pinned seeds never move; a tier never leaves its slots.
 * `positions` (entry id -> position) is updated in place.
 */
export function separateSeedTiers(params: {
  seeds: readonly DrawEntry[];
  positions: Map<string, number>;
  pinned: ReadonlySet<string>;
  size: number;
  rng: Rng;
}): void {
  const { seeds, positions, pinned, size, rng } = params;
  const settled = seeds.filter((e) => tierOf(e.seed as number) === 0 || pinned.has(e.id));
  const placed = new Map(settled.map((e) => [positions.get(e.id) as number, e.unitId ?? null]));
  const tiers = [...new Set(seeds.map((e) => tierOf(e.seed as number)))].filter((t) => t > 0).sort((a, b) => a - b);
  for (const tier of tiers) {
    const members = seeds.filter((e) => tierOf(e.seed as number) === tier && !pinned.has(e.id));
    if (members.length === 0) continue;
    const items = members.map((e) => ({ id: e.id, unit: e.unitId ?? null }));
    const slots = members.map((e) => positions.get(e.id) as number);
    const assigned = members.length === 1 ? slots : spreadInBracket({ items, slots, placed, size, rng });
    members.forEach((e, i) => {
      positions.set(e.id, assigned[i] as number);
      placed.set(assigned[i] as number, e.unitId ?? null);
    });
  }
}

/** Total weighted same-unit cost of a bracket and its first-round same-unit pairs. */
export function knockoutUnitCost(
  positions: readonly BracketPositionData[],
  size: number,
  unitOf: (entryId: string) => string | null | undefined,
): { cost: number; firstRoundPairs: number } {
  const ledger = new BracketUnits(size);
  const unitAt = new Map<number, string>();
  let cost = 0;
  let firstRoundPairs = 0;
  for (const p of positions) {
    const unit = p.entryId ? unitOf(p.entryId) : null;
    if (!unit) continue;
    cost += ledger.cost(unit, p.position);
    if (unitAt.get(partnerPosition(p.position)) === unit) firstRoundPairs++;
    ledger.add(p.position, unit);
    unitAt.set(p.position, unit);
  }
  return { cost, firstRoundPairs };
}
