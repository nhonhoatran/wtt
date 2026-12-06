import type { GroupAllocation } from './group-allocation.js';
import type { DrawEntry } from './types.js';
import { countUnitCollisions, unitCollisionFloor } from './unit-spread.js';

const MAX_ATTEMPTS = 16;
/** Keeps the work for very large draws bounded: attempts x entries stays near this. */
const ATTEMPT_BUDGET = 2000;

/**
 * Greedy placement can miss a reachable result, so it runs a few times on the same rng (the call order is fixed,
 * so the stored seed still replays the draw) and keeps the fewest collisions, stopping as soon as the floor is met.
 * `run` receives empty groups; the first attempt uses `first`.
 */
export function bestOfUnitAttempts(
  run: (groups: GroupAllocation[]) => GroupAllocation[],
  first: GroupAllocation[],
  fresh: () => GroupAllocation[],
  entries: readonly DrawEntry[],
): GroupAllocation[] {
  const unitOf = new Map(entries.map((e) => [e.id, e.unitId ?? null]));
  const floor = unitCollisionFloor(entries.map((e) => e.unitId), first.length);
  const attempts = Math.max(2, Math.min(MAX_ATTEMPTS, Math.floor(ATTEMPT_BUDGET / Math.max(1, entries.length))));
  let best = run(first);
  let bestCollisions = countUnitCollisions(best, (id) => unitOf.get(id));
  for (let i = 1; i < attempts && bestCollisions > floor; i++) {
    const candidate = run(fresh());
    const collisions = countUnitCollisions(candidate, (id) => unitOf.get(id));
    if (collisions < bestCollisions) {
      best = candidate;
      bestCollisions = collisions;
    }
  }
  return best;
}
