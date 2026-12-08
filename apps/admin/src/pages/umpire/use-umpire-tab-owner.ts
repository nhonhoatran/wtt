import { useEffect, useState } from 'react';
import { encodeHeartbeat, heartbeatKey, heartbeatOwner, lockName, OWNER_HEARTBEAT_MS, OWNER_RETRY_MS } from './live-point-tab-owner';

export type TabOwner = 'checking' | 'owner' | 'other';

/** Web Locks where the browser has them (released by the browser when the tab goes away), else a storage heartbeat. */
function useLockOwner(matchId: string, enabled: boolean, set: (value: TabOwner) => void) {
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let release: (() => void) | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const attempt = () => {
      void navigator.locks
        .request(lockName(matchId), { ifAvailable: true }, (lock) => {
          if (!lock || !alive) {
            if (alive) {
              set('other');
              retry = setTimeout(attempt, OWNER_RETRY_MS);
            }
            return;
          }
          set('owner');
          return new Promise<void>((resolve) => {
            release = resolve;
          });
        })
        .catch(() => alive && set('owner'));
    };
    attempt();
    return () => {
      alive = false;
      clearTimeout(retry);
      release?.();
    };
  }, [matchId, enabled]);
}

function useHeartbeatOwner(matchId: string, enabled: boolean, set: (value: TabOwner) => void) {
  useEffect(() => {
    if (!enabled) return;
    const tab = crypto.randomUUID?.() ?? String(Math.random());
    const key = heartbeatKey(matchId);
    const beat = () => {
      try {
        const now = Date.now();
        if (heartbeatOwner(localStorage.getItem(key), tab, now) === 'other') return set('other');
        localStorage.setItem(key, encodeHeartbeat(tab, now));
        // Two tabs that wrote at once: the last write wins, the other sees it on its next beat.
        set(heartbeatOwner(localStorage.getItem(key), tab, now) === 'other' ? 'other' : 'owner');
      } catch {
        set('owner');
      }
    };
    beat();
    const timer = setInterval(beat, OWNER_HEARTBEAT_MS);
    // A woken background tab must not tap before its next 2 s beat: beat at once on wake and when another tab writes the key.
    // The server stays safe either way (clientKey + expectedSeq); this only narrows the two-owner window.
    const onWake = () => document.hidden || beat();
    const onStorage = (e: StorageEvent) => e.key === key && beat();
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('storage', onStorage);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('storage', onStorage);
      try {
        if (heartbeatOwner(localStorage.getItem(key), tab, Date.now()) === 'mine') localStorage.removeItem(key);
      } catch {
        // Blocked storage: the heartbeat goes stale on its own.
      }
    };
  }, [matchId, enabled]);
}

/** Only the owner tab of a match may tap; the other one shows a message and keeps trying until the owner leaves. */
export function useUmpireTabOwner(matchId: string): TabOwner {
  const [owner, setOwner] = useState<TabOwner>('checking');
  const hasLocks = typeof navigator !== 'undefined' && 'locks' in navigator;
  useLockOwner(matchId, hasLocks, setOwner);
  useHeartbeatOwner(matchId, !hasLocks, setOwner);
  return owner;
}
