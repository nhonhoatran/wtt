import type { GroupAllocation } from './group-allocation.js';
import type { Rng } from './seeded-random.js';

export type UnitOf = (entryId: string) => string | null | undefined;

/** Collisions of one group: for every unit, members beyond the first. */
const cellCost = (count: number): number => (count > 1 ? count - 1 : 0);

/** Entries sharing a unit inside one group, summed over all groups (entries without a unit never collide). */
export function countUnitCollisions(groups: readonly GroupAllocation[], unitOf: UnitOf): number {
  let total = 0;
  for (const group of groups) {
    const seen = new Map<string, number>();
    for (const member of group.members) {
      const unit = unitOf(member.entryId);
      if (unit) seen.set(unit, (seen.get(unit) ?? 0) + 1);
    }
    for (const count of seen.values()) total += cellCost(count);
  }
  return total;
}

/** Least collisions any draw can reach: a unit with more entries than groups must double up, sum of (n_u - groups). */
export function unitCollisionFloor(unitIds: readonly (string | null | undefined)[], groupCount: number): number {
  const sizes = new Map<string, number>();
  for (const unit of unitIds) if (unit) sizes.set(unit, (sizes.get(unit) ?? 0) + 1);
  let floor = 0;
  for (const size of sizes.values()) floor += Math.max(0, size - groupCount);
  return floor;
}

/** Unit members already placed per group; shared by all placement rounds of one draw. */
export class UnitLedger {
  private readonly perGroup: Map<string, number>[];

  constructor(groupCount: number) {
    this.perGroup = Array.from({ length: groupCount }, () => new Map());
  }

  count(group: number, unit: string): number {
    return this.perGroup[group]?.get(unit) ?? 0;
  }

  add(group: number, unit: string | null, by = 1): void {
    if (!unit) return;
    const row = this.perGroup[group] as Map<string, number>;
    row.set(unit, (row.get(unit) ?? 0) + by);
  }
}

export interface SpreadItem {
  id: string;
  unit: string | null;
}

/** Collisions saved (positive) by swapping the groups of a and b; units differ and are non-null here or the swap is neutral. */
function swapGain(ledger: UnitLedger, a: SpreadItem, ga: number, b: SpreadItem, gb: number): number {
  if (a.unit === b.unit) return 0;
  let gain = 0;
  if (a.unit) {
    gain += cellCost(ledger.count(ga, a.unit)) + cellCost(ledger.count(gb, a.unit));
    gain -= cellCost(ledger.count(ga, a.unit) - 1) + cellCost(ledger.count(gb, a.unit) + 1);
  }
  if (b.unit) {
    gain += cellCost(ledger.count(ga, b.unit)) + cellCost(ledger.count(gb, b.unit));
    gain -= cellCost(ledger.count(ga, b.unit) + 1) + cellCost(ledger.count(gb, b.unit) - 1);
  }
  return gain;
}

/** Pairwise exchange between groups until no swap lowers the collisions (capped, so it always ends). */
function repair(items: readonly SpreadItem[], groupOf: number[], ledger: UnitLedger): void {
  const cap = items.length * items.length;
  for (let round = 0; round < cap; round++) {
    let improved = false;
    for (let i = 0; i < items.length && !improved; i++) {
      for (let j = i + 1; j < items.length && !improved; j++) {
        const [gi, gj] = [groupOf[i] as number, groupOf[j] as number];
        if (gi === gj || swapGain(ledger, items[i] as SpreadItem, gi, items[j] as SpreadItem, gj) <= 0) continue;
        const [a, b] = [items[i] as SpreadItem, items[j] as SpreadItem];
        ledger.add(gi, a.unit, -1); ledger.add(gj, a.unit, 1);
        ledger.add(gj, b.unit, -1); ledger.add(gi, b.unit, 1);
        [groupOf[i], groupOf[j]] = [gj, gi];
        improved = true;
      }
    }
    if (!improved) return;
  }
}

/**
 * Places `items` onto the group slots listed in `targets` (a multiset of group indexes, one per item) with the fewest
 * collisions given what `ledger` already holds. Largest units go first, ties on the most free slots, then the rng.
 * Returns the group index of each item (same order as `items`) and records the placement in `ledger`.
 */
export function spreadByUnit(items: readonly SpreadItem[], targets: readonly number[], rng: Rng, ledger: UnitLedger): number[] {
  const free = new Map<number, number>();
  for (const group of targets) free.set(group, (free.get(group) ?? 0) + 1);
  const unitSize = new Map<string, number>();
  for (const item of items) if (item.unit) unitSize.set(item.unit, (unitSize.get(item.unit) ?? 0) + 1);
  const sizeOf = (item: SpreadItem): number => (item.unit ? (unitSize.get(item.unit) as number) : 0);
  const order = rng.shuffle(items.map((_, i) => i)).sort((x, y) => sizeOf(items[y] as SpreadItem) - sizeOf(items[x] as SpreadItem));

  const groupOf: number[] = new Array(items.length).fill(-1);
  for (const index of order) {
    const item = items[index] as SpreadItem;
    const open = [...free.entries()].filter(([, slots]) => slots > 0).sort((p, q) => p[0] - q[0]);
    if (open.length === 0) throw new Error('spreadByUnit needs at least one target slot per item');
    const cost = (group: number): number => (item.unit ? ledger.count(group, item.unit) : 0);
    const best = Math.min(...open.map(([group]) => cost(group)));
    const cheapest = open.filter(([group]) => cost(group) === best);
    const most = Math.max(...cheapest.map(([, slots]) => slots));
    const ties = cheapest.filter(([, slots]) => slots === most);
    const [group] = ties.length === 1 ? (ties[0] as [number, number]) : (ties[rng.int(ties.length)] as [number, number]);
    groupOf[index] = group;
    free.set(group, (free.get(group) as number) - 1);
    ledger.add(group, item.unit);
  }
  repair(items, groupOf, ledger);
  return groupOf;
}
