import { useEffect, type MutableRefObject } from 'react';
import type { QueuedPoint } from './live-point-queue-storage';

const IDLE_REFRESH_MS = 8000;

interface WakeRefs {
  alive: MutableRefObject<boolean>;
  timer: MutableRefObject<ReturnType<typeof setTimeout> | undefined>;
  retryPending: MutableRefObject<boolean>;
  failures: MutableRefObject<number>;
  queueRef: MutableRefObject<QueuedPoint[]>;
  inFlight: MutableRefObject<number>;
  /** Taps wait on the phone because the match is finished: only reading goes on (a cancelled finish releases them). */
  heldRef: MutableRefObject<boolean>;
  stoppedRef: MutableRefObject<boolean>;
}

/** Start-up send, idle polling and the "back online / tab visible again" wake-up of the point queue. */
export function useLivePointWake(refs: WakeRefs, flush: () => Promise<void>, refresh: (background: boolean) => Promise<void>) {
  useEffect(() => {
    const { alive, timer, retryPending, failures, queueRef, inFlight, heldRef, stoppedRef } = refs;
    alive.current = true;
    void refresh(false);
    if (queueRef.current.length > 0 && !heldRef.current) void flush();
    const wake = () => {
      clearTimeout(timer.current);
      retryPending.current = false;
      failures.current = 0;
      void (queueRef.current.length > 0 && !heldRef.current ? flush() : refresh(true));
    };
    const onVisible = () => document.hidden || wake();
    const idle = setInterval(() => {
      if (!document.hidden && !stoppedRef.current && inFlight.current === 0 && (queueRef.current.length === 0 || heldRef.current)) void refresh(true);
    }, IDLE_REFRESH_MS);
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
      clearInterval(idle);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [flush, refresh, refs]);
}
