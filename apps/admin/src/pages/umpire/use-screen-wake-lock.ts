import { useEffect } from 'react';

/** Keeps the umpire's screen on while the page is visible; browsers without the API (or a refusal) are simply ignored. */
export function useScreenWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let active = true;
    const acquire = async () => {
      try {
        const next = await navigator.wakeLock?.request('screen');
        if (!next) return;
        if (active) lock = next;
        else await next.release();
      } catch {
        // Low battery or a policy refusal: the screen may dim, scoring still works.
      }
    };
    const onVisible = () => {
      if (!document.hidden) void acquire();
    };
    void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, []);
}
