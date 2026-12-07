import { rateLimitKey } from '@kamito/shared/rate-limit-key';

/**
 * Own per-IP budget for the live-score poll, apart from the page budget: a venue's spectators share one IP, and a poll every
 * 3 s from each phone would otherwise use up the pages the same IP may open. The answer is a shared 2 s cache read, so the
 * ceiling only stops floods. Fixed window in this instance's memory; fails open when the table is full (like the page limiter).
 */
export const LIVE_POLL_WINDOW_MS = 60_000;
export const LIVE_POLL_MAX_PER_WINDOW = 1200;
export const LIVE_POLL_MAX_TRACKED = 20_000;

const windows = new Map<string, { count: number; resetAt: number }>();

/** Seconds to wait when over the budget, else null. */
export function livePollRetryAfter(ip: string, now = Date.now()): number | null {
  const key = rateLimitKey(ip);
  if (windows.size >= LIVE_POLL_MAX_TRACKED) {
    for (const [stored, entry] of windows) if (entry.resetAt <= now) windows.delete(stored);
  }
  let entry = windows.get(key);
  if (!entry || entry.resetAt <= now) {
    if (!entry && windows.size >= LIVE_POLL_MAX_TRACKED) return null;
    entry = { count: 0, resetAt: now + LIVE_POLL_WINDOW_MS };
    windows.set(key, entry);
  }
  entry.count += 1;
  return entry.count > LIVE_POLL_MAX_PER_WINDOW ? Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) : null;
}

export const resetLivePollRateLimit = (): void => windows.clear();
