export interface Ratio {
  num: number;
  den: number;
}

/**
 * Compares a.num/a.den with b.num/b.den without dividing: cross-multiplication, so a player
 * who lost no games (den 0) never causes NaN/Infinity. Both den 0 -> equal; only one den 0 -> that one is larger.
 * Returns >0 when a is larger, <0 when b is larger, 0 when equal.
 */
export function compareRatio(a: Ratio, b: Ratio): number {
  if (a.den === 0 && b.den === 0) return 0;
  if (a.den === 0) return 1;
  if (b.den === 0) return -1;
  return a.num * b.den - b.num * a.den;
}

/**
 * Policy for tiebreak and best-placed criteria (0/0 = 0, lead-chosen 2026-12-04): a ratio with nothing
 * contested (0/0, e.g. only walkovers under COUNT_PLAYED_ONLY) is worth 0, so it is level with a ratio
 * of 0/n and below every ratio with data; it never wins. n/0 (n > 0) still beats every finite ratio and
 * two n/0 stay level. `compareRatio` itself keeps its plain semantics.
 */
export function compareContestedRatio(a: Ratio, b: Ratio): number {
  const contested = (r: Ratio): Ratio => (r.num === 0 && r.den === 0 ? { num: 0, den: 1 } : r);
  return compareRatio(contested(a), contested(b));
}
