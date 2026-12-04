/**
 * A redraw starts from the draft's group count. If entries were added since, that count can now make a group
 * larger than the cap and the first preview is refused; the wizard then restarts from the default sizing.
 * Returns the seed without `groupCount`, or null when no fallback applies.
 */
export function seedWithoutOversizedGroupCount<T extends { groupCount?: number | null }>(seed: T, error: unknown): T | null {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  if (code !== 'GROUP_TOO_LARGE' || typeof seed.groupCount !== 'number') return null;
  const rest = { ...seed };
  delete rest.groupCount;
  return rest;
}

/**
 * Whether a failed preview is only the oversized-draft fallback (hidden, the wizard restarts by itself).
 * Only the first preview (`body === null`, the defaults query) can be that case; a refusal of the user's own edit must always show.
 */
export function isDraftSizingFallback(body: unknown, seed: { groupCount?: number | null }, failure: unknown): boolean {
  return body === null && seedWithoutOversizedGroupCount(seed, failure) !== null;
}
