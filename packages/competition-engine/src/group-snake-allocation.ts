import type { GroupAllocation } from './group-allocation.js';
import type { Rng } from './seeded-random.js';
import type { DrawEntry } from './types.js';
import { spreadByUnit, UnitLedger, type SpreadItem } from './unit-spread.js';

function bySeed(a: DrawEntry, b: DrawEntry): number {
  const seedA = a.seed as number;
  const seedB = b.seed as number;
  if (seedA !== seedB) return seedA - seedB;
  return (b.pointsAtEntry ?? 0) - (a.pointsAtEntry ?? 0);
}

/** Group index for each of the `total` places in snake order: A..G, then G..A, skipping groups that are already full. */
function snakeOrder(sizes: readonly number[]): number[] {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const filled = sizes.map(() => 0);
  const order: number[] = [];
  for (let row = 0; order.length < total; row++) {
    const columns = sizes.map((_, g) => g);
    if (row % 2 === 1) columns.reverse();
    for (const g of columns) {
      if ((filled[g] as number) < (sizes[g] as number)) {
        filled[g] = (filled[g] as number) + 1;
        order.push(g);
      }
    }
  }
  return order;
}

/**
 * Seed ranks (1-based) split into the lottery tiers 1 | 2 | 3-4 | 5-8 | 9-16 | ..., each cut at the end of a snake row
 * so one seed per group per row stays true when a tier is longer than the group count.
 */
function tiersOf(seedCount: number, groupCount: number): number[][] {
  const tiers: number[][] = [];
  for (let from = 1; from <= seedCount; ) {
    const tierEnd = from <= 2 ? from : 2 ** Math.ceil(Math.log2(from));
    const rowEnd = Math.ceil(from / groupCount) * groupCount;
    const to = Math.min(seedCount, tierEnd, rowEnd);
    tiers.push(Array.from({ length: to - from + 1 }, (_, i) => from + i));
    from = to + 1;
  }
  return tiers;
}

/**
 * Snake seeding (ITTF): seed 1 to A, 2 to B, ... then back; seeds of one tier are drawn at random into that tier's groups.
 * Unseeded entries are drawn into the places that remain. With `separateByUnit`, entries of one unit are spread over
 * the groups of the tier (or over the remaining places) instead of the plain lottery; seeds never leave their tier.
 * `groups` comes empty from `allocateGroups`; `sizes` are its validated group sizes.
 */
export function allocateSnake(params: {
  entries: readonly DrawEntry[];
  groups: GroupAllocation[];
  sizes: readonly number[];
  rng: Rng;
  separateByUnit: boolean;
}): GroupAllocation[] {
  const { entries, groups, sizes, rng, separateByUnit } = params;
  const seeded = entries.filter((e) => e.seed != null).sort(bySeed);
  const unseeded = entries.filter((e) => e.seed == null);
  const snake = snakeOrder(sizes);
  const ledger = new UnitLedger(groups.length);

  const place = (items: readonly DrawEntry[], targets: readonly number[]): void => {
    if (items.length === 0) return;
    let assigned: number[];
    if (separateByUnit) {
      const spreadItems: SpreadItem[] = items.map((e) => ({ id: e.id, unit: e.unitId ?? null }));
      assigned = spreadByUnit(spreadItems, targets, rng, ledger);
    } else {
      const order = rng.shuffle(items.map((_, i) => i));
      assigned = new Array<number>(items.length);
      order.forEach((itemIndex, i) => {
        assigned[itemIndex] = targets[i] as number;
      });
    }
    items.forEach((entry, i) => {
      const group = groups[assigned[i] as number] as GroupAllocation;
      group.members.push({ entryId: entry.id, slot: group.members.length + 1 });
    });
  };

  for (const tier of tiersOf(seeded.length, groups.length)) {
    place(tier.map((rank) => seeded[rank - 1] as DrawEntry), tier.map((rank) => snake[rank - 1] as number));
  }
  place(unseeded, snake.slice(seeded.length));
  return groups;
}
