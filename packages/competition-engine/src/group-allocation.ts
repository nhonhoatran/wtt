import { splitEvenly } from './bracket-size.js';
import { allocatePotsSeparated } from './group-pot-unit-allocation.js';
import { bestOfUnitAttempts } from './group-unit-attempts.js';
import { allocateSnake, checkSnakePins, type GroupPinWarning } from './group-snake-allocation.js';
import type { Rng } from './seeded-random.js';
import { DrawParamsError, type DrawEntry, type GroupPin, type GroupSeedingMode } from './types.js';

export const MIN_GROUP_SIZE = 3;
export const MAX_GROUP_SIZE = 20;
const MAX_GROUPS = 26;

export interface GroupMemberSlot {
  entryId: string;
  /** 1 = pot 1 (top seeds). Also the slot used by the round-robin schedule. */
  slot: number;
}

export interface GroupAllocation {
  code: string;
  members: GroupMemberSlot[];
}

export function groupCodes(count: number): string[] {
  if (!Number.isInteger(count) || count < 1 || count > MAX_GROUPS) {
    throw new DrawParamsError('INVALID_PARAMS', `Group count must be 1..${MAX_GROUPS}, got ${count}`);
  }
  return Array.from({ length: count }, (_, i) => String.fromCharCode(65 + i));
}

export function groupSizes(entryCount: number, groupCount: number): number[] {
  const sizes = splitEvenly(entryCount, groupCount);
  if ((sizes.at(-1) ?? 0) < MIN_GROUP_SIZE) {
    throw new DrawParamsError('NOT_ENOUGH_ENTRIES', `${entryCount} entries make groups smaller than ${MIN_GROUP_SIZE}`);
  }
  if ((sizes[0] ?? 0) > MAX_GROUP_SIZE) {
    throw new DrawParamsError('INVALID_PARAMS', `Groups hold at most ${MAX_GROUP_SIZE} entries, got ${sizes[0]}`);
  }
  return sizes;
}

function byStrength(a: DrawEntry, b: DrawEntry): number {
  const seedA = a.seed ?? Infinity;
  const seedB = b.seed ?? Infinity;
  if (seedA !== seedB) return seedA < seedB ? -1 : 1;
  return (b.pointsAtEntry ?? 0) - (a.pointsAtEntry ?? 0);
}

/**
 * Pot 1 (the strongest G) goes to groups A..G in order; every later pot is dealt to groups in random order.
 * `mode: 'SNAKE'` places seeds by the snake with a tier lottery; `separateByUnit` spreads entries of one unit over groups.
 * Both off (the default) runs the original loop below with the same rng calls, so old draws replay identically.
 */
export function allocateGroups(params: {
  entries: readonly DrawEntry[];
  groupCount: number;
  rng: Rng;
  mode?: GroupSeedingMode;
  separateByUnit?: boolean;
  /** SNAKE only: seeds placed into a chosen group before the draw. */
  pins?: readonly GroupPin[];
}): GroupAllocation[] {
  const { entries, groupCount, rng, mode, separateByUnit, pins = [] } = params;
  const sizes = groupSizes(entries.length, groupCount);
  const sorted = [...entries].sort(byStrength);
  const groups: GroupAllocation[] = groupCodes(groupCount).map((code) => ({ code, members: [] }));
  if (pins.length > 0 && mode !== 'SNAKE') throw new DrawParamsError('INVALID_PIN', 'Group pins need snake seeding', { pinEntryIds: pins.map((p) => p.entryId) });
  if (mode === 'SNAKE' || separateByUnit) {
    const run = (target: GroupAllocation[]) =>
      mode === 'SNAKE' ? allocateSnake({ entries, groups: target, sizes, rng, separateByUnit: separateByUnit === true, pins }) : allocatePotsSeparated({ sorted, groups: target, rng });
    if (!separateByUnit) return run(groups);
    return bestOfUnitAttempts(run, groups, () => groupCodes(groupCount).map((code) => ({ code, members: [] })), entries);
  }

  for (let start = 0, pot = 0; start < sorted.length; start += groupCount, pot++) {
    const order = pot === 0 ? groups.map((_, i) => i) : rng.shuffle(groups.map((_, i) => i));
    sorted.slice(start, start + groupCount).forEach((entry, i) => {
      (groups[order[i] as number] as GroupAllocation).members.push({ entryId: entry.id, slot: pot + 1 });
    });
  }
  return groups;
}

/** Sibling of `allocateGroups` for SNAKE pins: validates them (INVALID_PIN) and returns their warnings without drawing. */
export function groupPinWarnings(params: { entries: readonly DrawEntry[]; groupCount: number; pins: readonly GroupPin[] }): GroupPinWarning[] {
  const { entries, groupCount, pins } = params;
  if (pins.length === 0) return [];
  return checkSnakePins({ entries, sizes: groupSizes(entries.length, groupCount), codes: groupCodes(groupCount), pins });
}
