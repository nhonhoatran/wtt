const inFlight = new Map<string, Promise<unknown>>();
const recent = new Map<string, { expiresAt: number; value: unknown }>();
/** The micro-cache only covers a Redis outage, so a small bound is enough; the oldest key goes first. */
export const MICRO_CACHE_MAX_KEYS = 500;

/**
 * Concurrent callers with the same key share one in-flight promise (per process). The entry is removed when it settles,
 * success or failure, so a rejection is shared by the callers that were waiting but never cached.
 */
export function singleFlight<T>(key: string, run: () => Promise<T>): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;
  const promise = (async () => run())().finally(() => {
    if (inFlight.get(key) === promise) inFlight.delete(key);
  });
  inFlight.set(key, promise);
  return promise;
}

/** Short per-process copy of a successful answer, used only while the shared Redis cache is unavailable. Failures are never kept. */
export async function microCache<T>(key: string, ttlMs: number, run: () => Promise<T>, now: () => number = Date.now): Promise<T> {
  const hit = recent.get(key);
  if (hit && hit.expiresAt > now()) return hit.value as T;
  recent.delete(key);
  const value = await run();
  recent.delete(key);
  for (const [other, entry] of recent) if (entry.expiresAt <= now()) recent.delete(other);
  recent.set(key, { expiresAt: now() + ttlMs, value });
  if (recent.size > MICRO_CACHE_MAX_KEYS) recent.delete(recent.keys().next().value as string);
  return value;
}

/** Test hook: forget every in-flight call and cached answer. */
export function resetSingleFlight(): void {
  inFlight.clear();
  recent.clear();
}
