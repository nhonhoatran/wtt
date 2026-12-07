import { rateLimitKey } from '@kamito/shared/rate-limit-key';

/**
 * Own per-IP budget for the live-score poll, apart from the page budget: a venue's spectators share one IP, and a poll every
 * 3 s from each phone would otherwise use up the pages the same IP may open. The answer is a shared 2 s cache read, so the
 * ceiling is high (about 300 phones behind one IP at 20 polls a minute) and only stops floods. Fixed window kept in this
 * instance's memory: with N replicas the real ceiling is N times this number. Fails open when the table is full.
 */
export const LIVE_POLL_WINDOW_MS = 60_000;
export const LIVE_POLL_MAX_PER_WINDOW = 6000;
export const LIVE_POLL_MAX_TRACKED = 20_000;

const windows = new Map<string, { count: number; resetAt: number }>();
let sweepAt = 0;

/** Expired windows are dropped at most once per window, like the page limiter, so a full table is not walked on every request. */
function sweep(now: number): void {
  if (now < sweepAt) return;
  for (const [stored, entry] of windows) if (entry.resetAt <= now) windows.delete(stored);
  sweepAt = now + LIVE_POLL_WINDOW_MS;
}

/** Seconds to wait when over the budget, else null. */
export function livePollRetryAfter(ip: string, now = Date.now()): number | null {
  const key = rateLimitKey(ip);
  let entry = windows.get(key);
  if (!entry || entry.resetAt <= now) {
    if (!entry && windows.size >= LIVE_POLL_MAX_TRACKED) {
      sweep(now);
      if (windows.size >= LIVE_POLL_MAX_TRACKED) return null;
    }
    entry = { count: 0, resetAt: now + LIVE_POLL_WINDOW_MS };
    windows.set(key, entry);
  }
  entry.count += 1;
  return entry.count > LIVE_POLL_MAX_PER_WINDOW ? Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) : null;
}

export const resetLivePollRateLimit = (): void => {
  windows.clear();
  sweepAt = 0;
};
