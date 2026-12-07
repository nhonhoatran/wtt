import type { SeedPin } from './draw-types';

type DraftSeed = { groupCount?: number | null; seedCount?: number | null; pins?: SeedPin[] | null };

const codeOf = (error: unknown) => (error as { code?: unknown } | null | undefined)?.code;

/**
 * A redraw starts from the draft's group count. If entries were added since, that count can now make a group
 * larger than the cap and the first preview is refused; the wizard then restarts from the default sizing.
 * Returns the seed without `groupCount` (and without the draft's pins, which were checked against the old groups),
 * or null when no fallback applies.
 */
export function seedWithoutOversizedGroupCount<T extends DraftSeed>(seed: T, error: unknown): T | null {
  if (codeOf(error) !== 'GROUP_TOO_LARGE' || typeof seed.groupCount !== 'number') return null;
  const rest = { ...seed };
  delete rest.groupCount;
  delete rest.pins;
  return rest;
}

/** Refusals a draft's pins or its carried seed count can cause once entries changed (withdrawn, reseeded, a smaller bracket). */
const STALE_PIN_CODES = new Set(['INVALID_PIN', 'INVALID_SEED', 'PINS_REQUIRE_SNAKE']);

/**
 * A redraw also starts from the draft's pins and the seed count they were checked against. When the first preview
 * refuses them, the wizard retries once without both (the API then picks the default seed count).
 * Returns that seed, or null when no fallback applies.
 */
export function seedWithoutStalePins<T extends DraftSeed>(seed: T, error: unknown): T | null {
  if (!STALE_PIN_CODES.has(codeOf(error) as string) || (!seed.pins?.length && seed.seedCount == null)) return null;
  const rest = { ...seed };
  delete rest.pins;
  delete rest.seedCount;
  return rest;
}

/** The seed to retry a refused first preview with, or null. */
export const draftSeedFallback = <T extends DraftSeed>(seed: T, error: unknown): T | null =>
  seedWithoutOversizedGroupCount(seed, error) ?? seedWithoutStalePins(seed, error);

/**
 * Whether a failed preview is only a draft fallback (hidden, the wizard restarts by itself).
 * Only the first preview (`body === null`, the defaults query) can be that case; a refusal of the user's own edit must always show.
 */
export function isDraftSizingFallback(body: unknown, seed: DraftSeed, failure: unknown): boolean {
  return body === null && draftSeedFallback(seed, failure) !== null;
}
