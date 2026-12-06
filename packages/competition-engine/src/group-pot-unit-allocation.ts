import type { GroupAllocation } from './group-allocation.js';
import type { Rng } from './seeded-random.js';
import type { DrawEntry } from './types.js';
import { spreadByUnit, UnitLedger } from './unit-spread.js';

/**
 * Pot order with unit separation: pot 1 stays fixed on A..G; every later pot is spread over the groups so entries of
 * one unit meet as late as possible. A partial last pot goes to the first k groups of a random order, as without separation.
 * `sorted` is the strength order and `groups` the empty groups, both prepared by `allocateGroups`.
 */
export function allocatePotsSeparated(params: { sorted: readonly DrawEntry[]; groups: GroupAllocation[]; rng: Rng }): GroupAllocation[] {
  const { sorted, groups, rng } = params;
  const groupCount = groups.length;
  const ledger = new UnitLedger(groupCount);
  for (let start = 0, pot = 0; start < sorted.length; start += groupCount, pot++) {
    const members = sorted.slice(start, start + groupCount);
    const items = members.map((e) => ({ id: e.id, unit: e.unitId ?? null }));
    const targets = pot === 0 ? groups.map((_, i) => i) : rng.shuffle(groups.map((_, i) => i)).slice(0, members.length);
    const assigned = pot === 0 ? targets.slice(0, members.length) : spreadByUnit(items, targets, rng, ledger);
    if (pot === 0) items.forEach((item, i) => ledger.add(i, item.unit));
    members.forEach((entry, i) => {
      (groups[assigned[i] as number] as GroupAllocation).members.push({ entryId: entry.id, slot: pot + 1 });
    });
  }
  return groups;
}
