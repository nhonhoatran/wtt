import { isPowerOfTwo, partnerPosition } from './bracket-size.js';
import { DrawParamsError, type BracketPositionData } from './types.js';

/**
 * Pure bracket geometry shared by group placement tests and slot exchange: one rule set for
 * "which half / quarter is a slot in" and "where may a seed stand". Positions are 1-based.
 */

export function halfOf(position: number, size: number): 1 | 2 {
  return position <= size / 2 ? 1 : 2;
}

/** Size 2 has no quarters: the half index is returned instead. */
export function quarterOf(position: number, size: number): 1 | 2 | 3 | 4 {
  if (size < 4) return position <= size / 2 ? 1 : 2;
  return Math.ceil(position / (size / 4)) as 1 | 2 | 3 | 4;
}

export function firstRoundPartner(position: number): number {
  return partnerPosition(position);
}

/**
 * Positions seed `seed` may take under seedPositions' pattern: seed 1 at 1, seed 2 at `size`, each
 * following tier (seeds k+1..2k) on the section boundaries (S/2 and S/2+1 for 3-4, quarter boundaries for 5-8, ...)
 * that the earlier tiers did not take. Ascending.
 */
export function seedTierPositions(size: number, seed: number): number[] {
  if (!isPowerOfTwo(size) || size < 2) throw new DrawParamsError('INVALID_SIZE', `Invalid bracket size: ${size}`);
  if (!Number.isInteger(seed) || seed < 1 || seed > size) {
    throw new DrawParamsError('INVALID_SEED', `Seed ${seed} does not fit a bracket of ${size}`);
  }
  if (seed === 1) return [1];
  if (seed === 2) return [size];
  const taken = new Set([1, size]);
  for (let tier = 2; tier < size; tier *= 2) {
    const step = size / tier;
    const free: number[] = [];
    for (let boundary = 1; boundary < tier; boundary++) {
      for (const position of [boundary * step, boundary * step + 1]) if (!taken.has(position)) free.push(position);
    }
    if (seed <= tier * 2) return free;
    for (const position of free) taken.add(position);
  }
  return [];
}

export interface GroupLayoutIssues {
  seeding: number;
  halves: number;
  firstRound: number;
  quarters: number;
}

interface GroupSlot {
  group: string;
  place: number;
  position: number;
}

function groupSlotOf(slot: BracketPositionData, bestGroups?: ReadonlyMap<number, string>): GroupSlot | null {
  const ref = slot.sourceRef;
  if (ref?.type === 'GROUP_PLACE') return { group: ref.group, place: ref.place, position: slot.position };
  if (ref?.type === 'BEST_PLACED') {
    const group = bestGroups?.get(slot.position);
    return group === undefined ? null : { group, place: ref.place, position: slot.position };
  }
  return null;
}

/**
 * Counts rule breaks of a group-fed knockout. A slot belongs to group g when its sourceRef is GROUP_PLACE g (placeholder or
 * filled), or when `bestGroups` maps its position to g. Rules: place 1 of group i (table order) on seedTierPositions(size, i+1);
 * place 2 in the half opposite place 1; place 3 in the half of place 2; place 4 in the half of place 1 (halves);
 * no first-round match between two slots of one group (firstRound); no two slots of one group in one quarter when size >= 8 (quarters).
 */
export function groupLayoutIssues(
  positions: readonly BracketPositionData[],
  size: number,
  groupCodes: readonly string[],
  bestGroups?: ReadonlyMap<number, string>,
): GroupLayoutIssues {
  const slots = positions.flatMap((p) => groupSlotOf(p, bestGroups) ?? []);
  const issues: GroupLayoutIssues = { seeding: 0, halves: 0, firstRound: 0, quarters: 0 };

  const placeOf = (group: string, place: number) => slots.find((s) => s.group === group && s.place === place)?.position;
  const sameHalf = (a: number | undefined, b: number | undefined) => a !== undefined && b !== undefined && halfOf(a, size) === halfOf(b, size);
  const differentHalf = (a: number | undefined, b: number | undefined) => a !== undefined && b !== undefined && halfOf(a, size) !== halfOf(b, size);

  groupCodes.forEach((group, i) => {
    const first = placeOf(group, 1);
    if (first !== undefined && i + 1 <= size && !seedTierPositions(size, i + 1).includes(first)) issues.seeding++;
  });
  for (const group of new Set(slots.map((s) => s.group))) {
    const [p1, p2, p3, p4] = [1, 2, 3, 4].map((place) => placeOf(group, place));
    if (sameHalf(p1, p2)) issues.halves++;
    if (differentHalf(p2, p3)) issues.halves++;
    if (differentHalf(p1, p4)) issues.halves++;
  }

  const groupAt = new Map(slots.map((s) => [s.position, s.group]));
  // A one-group draw is exempt: its winner and runner-up have nobody else to meet in the first round.
  for (const [position, group] of groupAt) {
    if (groupCodes.length > 1 && position % 2 === 1 && groupAt.get(firstRoundPartner(position)) === group) issues.firstRound++;
  }

  if (size >= 8) {
    const perQuarter = new Map<string, number>();
    for (const s of slots) {
      const key = `${quarterOf(s.position, size)}|${s.group}`;
      perQuarter.set(key, (perQuarter.get(key) ?? 0) + 1);
    }
    for (const count of perQuarter.values()) if (count > 1) issues.quarters += count - 1;
  }
  return issues;
}
