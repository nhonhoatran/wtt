// Pure and import-free: one tab per match may own the point queue (two tabs would overwrite each other's stored taps).

export const OWNER_HEARTBEAT_MS = 2000;
/** An owner that has not written for this long is gone (tab closed or frozen). */
export const OWNER_STALE_MS = 6000;
export const OWNER_RETRY_MS = 3000;

const HEARTBEAT_PREFIX = 'kamito.admin.umpire.owner.';

export const lockName = (matchId: string) => `live-point:${matchId}`;
export const heartbeatKey = (matchId: string) => `${HEARTBEAT_PREFIX}${matchId}`;

export type OwnerView = 'free' | 'mine' | 'other';

export const encodeHeartbeat = (tab: string, now: number): string => JSON.stringify({ tab, at: now });

/** Who holds the match according to the stored heartbeat; garbage and stale records read as free. */
export function heartbeatOwner(raw: string | null, tab: string, now: number): OwnerView {
  if (!raw) return 'free';
  try {
    const parsed = JSON.parse(raw) as { tab?: unknown; at?: unknown } | null;
    if (!parsed || typeof parsed.tab !== 'string' || typeof parsed.at !== 'number') return 'free';
    if (now - parsed.at > OWNER_STALE_MS) return 'free';
    return parsed.tab === tab ? 'mine' : 'other';
  } catch {
    return 'free';
  }
}
