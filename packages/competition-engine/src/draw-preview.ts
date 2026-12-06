import { bracketSize, splitEvenly } from './bracket-size.js';
import { MAX_GROUP_SIZE, MIN_GROUP_SIZE } from './group-allocation.js';
import { DrawParamsError } from './types.js';
import { unitCollisionFloor } from './unit-spread.js';

export interface DrawPreviewParams {
  kind: 'MAIN' | 'QUALIFYING' | 'GROUP';
  /** Confirmed entries going into this draw. */
  entryCount: number;
  /** MAIN: explicit seed count; otherwise round(seedRatio x size). */
  seedCount?: number;
  /** AppSetting draw.defaultSeedPercent / 100. */
  seedRatio?: number;
  /** MAIN: slots reserved for qualifiers. QUALIFYING: number of sections. */
  qualifierCount?: number;
  /** GROUP: explicit group count, else derived from groupSize. */
  groupCount?: number;
  /** GROUP: AppSetting draw.defaultGroupSize. */
  groupSize?: number;
  /** GROUP: places per group that advance, 1..4 (default 2). */
  advancePerGroup?: number;
  /** GROUP: slots for the best next-place finishers, 0..groups - 1 (default 0). */
  bestPlacedCount?: number;
  /** GROUP: unit of each confirmed entry (null = none), to report the least collisions any draw can reach. */
  unitIds?: readonly (string | null)[];
}

export interface DrawPreview {
  /** MAIN: bracket size; GROUP: size of the knockout that follows; QUALIFYING: null (see sectionSizes). */
  size: number | null;
  byeCount: number;
  seedCount: number;
  qualifierSlots: number;
  groupCount: number;
  /** QUALIFYING: bracket size of each section. */
  sectionSizes: number[];
  /** GROUP with `unitIds`: entries that must share a group with a unit mate however the draw goes. */
  unitCollisionFloor?: number;
}

/** The group count previewDraw uses: explicit, else ceil(entries / max(MIN_GROUP_SIZE, groupSize)). Exported so callers check the same numbers. */
export function resolveGroupCount(entryCount: number, groupCount?: number, groupSize?: number): number {
  return groupCount ?? Math.ceil(entryCount / Math.max(MIN_GROUP_SIZE, groupSize ?? MIN_GROUP_SIZE));
}

const EMPTY: DrawPreview = { size: null, byeCount: 0, seedCount: 0, qualifierSlots: 0, groupCount: 0, sectionSizes: [] };

export function previewDraw(params: DrawPreviewParams): DrawPreview {
  const { kind, entryCount } = params;
  if (!Number.isInteger(entryCount) || entryCount < 0) throw new DrawParamsError('INVALID_PARAMS', `Invalid entry count: ${entryCount}`);

  if (kind === 'MAIN') {
    const qualifierSlots = params.qualifierCount ?? 0;
    const size = bracketSize(entryCount + qualifierSlots);
    const wanted = params.seedCount ?? Math.round((params.seedRatio ?? 0) * size);
    const seedCount = Math.max(0, Math.min(wanted, Math.max(1, size / 2), entryCount));
    return { ...EMPTY, size, byeCount: size - entryCount - qualifierSlots, seedCount, qualifierSlots };
  }

  if (kind === 'QUALIFYING') {
    const sections = params.qualifierCount ?? 0;
    if (sections < 1) throw new DrawParamsError('INVALID_PARAMS', 'Qualifying needs at least one section');
    const sectionSizes = splitEvenly(entryCount, sections).map(bracketSize);
    const byeCount = sectionSizes.reduce((sum, size) => sum + size, 0) - entryCount;
    return { ...EMPTY, byeCount, seedCount: Math.min(sections, entryCount), qualifierSlots: sections, sectionSizes };
  }

  const advance = params.advancePerGroup ?? 2;
  if (!Number.isInteger(advance) || advance < 1 || advance > 4) {
    throw new DrawParamsError('INVALID_PARAMS', `advancePerGroup must be 1 to 4, got ${advance}`);
  }
  const groupCount = resolveGroupCount(entryCount, params.groupCount, params.groupSize);
  if (groupCount < 1) throw new DrawParamsError('INVALID_PARAMS', 'Group count must be at least 1');
  const smallestGroup = Math.floor(entryCount / groupCount);
  if (smallestGroup < MIN_GROUP_SIZE) {
    throw new DrawParamsError('NOT_ENOUGH_ENTRIES', `${entryCount} entries make groups smaller than ${MIN_GROUP_SIZE}`);
  }
  const largestGroup = Math.ceil(entryCount / groupCount);
  if (largestGroup > MAX_GROUP_SIZE) {
    throw new DrawParamsError('INVALID_PARAMS', `Groups hold at most ${MAX_GROUP_SIZE} entries, got ${largestGroup}`);
  }
  if (advance >= smallestGroup) {
    throw new DrawParamsError('INVALID_PARAMS', `${advance} advancing places need groups of more than ${advance} entries, got ${smallestGroup}`);
  }
  const best = params.bestPlacedCount ?? 0;
  if (!Number.isInteger(best) || best < 0 || best >= groupCount) {
    throw new DrawParamsError('INVALID_PARAMS', `bestPlacedCount must be 0 to ${groupCount - 1}, got ${best}`);
  }
  const qualifiers = groupCount * advance + best;
  const size = bracketSize(qualifiers);
  return { ...EMPTY, size, byeCount: size - qualifiers, seedCount: groupCount, groupCount, ...(params.unitIds && { unitCollisionFloor: unitCollisionFloor(params.unitIds, groupCount) }) };
}
