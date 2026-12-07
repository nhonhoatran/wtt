import type { GroupAllocation } from './group-allocation.js';
import type { Rng } from './seeded-random.js';
import { DrawParamsError, type DrawEntry, type GroupPin } from './types.js';
import { spreadByUnit, UnitLedger, type SpreadItem } from './unit-spread.js';

export type GroupPinWarning = 'PIN_OUTSIDE_TIER';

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

interface SnakeTier {
  /** Pinned seeds of the tier and their group index. */
  pinned: [DrawEntry, number][];
  /** Unpinned seeds of the tier and the group slots left for their lottery (one each). */
  items: DrawEntry[];
  targets: number[];
}

interface SnakePlan {
  tiers: SnakeTier[];
  /** Group slots left for the unseeded entries, in snake order. */
  rest: number[];
  warnings: GroupPinWarning[];
}

const pinError = (message: string, pins: readonly GroupPin[]) => new DrawParamsError('INVALID_PIN', message, { pinEntryIds: pins.map((p) => p.entryId) });

/**
 * Where the snake puts every seed tier once the pins are honoured (no rng). A pinned seed takes one slot of its group from
 * its tier's targets; a group outside the tier drops the seed's own target instead (PIN_OUTSIDE_TIER). Unseeded entries
 * get the remaining capacity in snake order, which is exactly the snake's tail when nothing is pinned.
 */
function planSnake(entries: readonly DrawEntry[], sizes: readonly number[], codes: readonly string[], pins: readonly GroupPin[]): SnakePlan {
  const seeded = entries.filter((e) => e.seed != null).sort(bySeed);
  const snake = snakeOrder(sizes);
  const seededIds = new Set(seeded.map((e) => e.id));
  const pinOf = new Map<string, number>();
  for (const pin of pins) {
    if (!seededIds.has(pin.entryId)) throw pinError(`Pin of ${pin.entryId}: not a seed`, [pin]);
    if (pinOf.has(pin.entryId)) throw pinError(`Pin of ${pin.entryId}: pinned twice`, [pin]);
    if (!codes.includes(pin.group)) throw pinError(`Pin of ${pin.entryId}: no group ${pin.group}`, [pin]);
    pinOf.set(pin.entryId, codes.indexOf(pin.group));
  }

  const used = sizes.map(() => 0);
  const warnings = new Set<GroupPinWarning>();
  const tiers = tiersOf(seeded.length, sizes.length).map((tier): SnakeTier => {
    const own = tier.map((rank) => snake[rank - 1] as number);
    const targets = [...own];
    const plan: SnakeTier = { pinned: [], items: [], targets };
    tier.forEach((rank, i) => {
      const entry = seeded[rank - 1] as DrawEntry;
      const group = pinOf.get(entry.id);
      if (group === undefined) {
        plan.items.push(entry);
        return;
      }
      plan.pinned.push([entry, group]);
      used[group] = (used[group] as number) + 1;
      // Outside the tier, or a group of the tier another pin of this tier already took: the row is no longer one seed per group.
      const hit = targets.indexOf(group);
      if (hit < 0) warnings.add('PIN_OUTSIDE_TIER');
      const at = [hit, targets.indexOf(own[i] as number)].find((index) => index >= 0) ?? targets.length - 1;
      targets.splice(at, 1);
    });
    for (const group of targets) used[group] = (used[group] as number) + 1;
    return plan;
  });

  const over = used.flatMap((count, g) => (count > (sizes[g] as number) ? [codes[g] as string] : []));
  if (over.length > 0) throw pinError(`Groups ${over.join(', ')} hold more seeds than places`, pins.filter((p) => over.includes(p.group)));
  const skip = [...used];
  const rest = snake.filter((g) => {
    if ((skip[g] as number) === 0) return true;
    skip[g] = (skip[g] as number) - 1;
    return false;
  });
  return { tiers, rest, warnings: [...warnings] };
}

/** Validates SNAKE group pins (INVALID_PIN, details.pinEntryIds) and returns their warnings without drawing. */
export function checkSnakePins(params: { entries: readonly DrawEntry[]; sizes: readonly number[]; codes: readonly string[]; pins: readonly GroupPin[] }): GroupPinWarning[] {
  return planSnake(params.entries, params.sizes, params.codes, params.pins).warnings;
}

/**
 * Snake seeding (ITTF): seed 1 to A, 2 to B, ... then back; seeds of one tier are drawn at random into that tier's groups.
 * Pinned seeds go straight to their group. Unseeded entries are drawn into the places that remain. With `separateByUnit`,
 * entries of one unit are spread over the groups of the tier (or over the remaining places) instead of the plain lottery;
 * seeds never leave their tier. `groups` comes empty from `allocateGroups`; `sizes` are its validated group sizes.
 */
export function allocateSnake(params: {
  entries: readonly DrawEntry[];
  groups: GroupAllocation[];
  sizes: readonly number[];
  rng: Rng;
  separateByUnit: boolean;
  pins?: readonly GroupPin[];
}): GroupAllocation[] {
  const { entries, groups, sizes, rng, separateByUnit } = params;
  const plan = planSnake(entries, sizes, groups.map((g) => g.code), params.pins ?? []);
  const unseeded = entries.filter((e) => e.seed == null);
  const ledger = new UnitLedger(groups.length);
  const add = (entry: DrawEntry, groupIndex: number): void => {
    const group = groups[groupIndex] as GroupAllocation;
    group.members.push({ entryId: entry.id, slot: group.members.length + 1 });
  };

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
    items.forEach((entry, i) => add(entry, assigned[i] as number));
  };

  for (const tier of plan.tiers) {
    for (const [entry, group] of tier.pinned) {
      add(entry, group);
      ledger.add(group, entry.unitId ?? null);
    }
    place(tier.items, tier.targets);
  }
  place(unseeded, plan.rest);
  return groups;
}
