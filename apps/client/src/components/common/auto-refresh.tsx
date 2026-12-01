'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import type { Locale } from '../../i18n/locales';
import { formatClock } from '../../lib/format-date-time';
import styles from './auto-refresh.module.css';

const JITTER = 0.2;
const MAX_BACKOFF_MS = 300_000;
/** Same-origin route the page-view limiter does not count (the proxy matcher excludes /api). */
const PROBE_PATH = '/api/health';
const PROBE_TIMEOUT_MS = 5000;

/** Delay to the next refresh: the period, doubled per consecutive failure up to 5 minutes, spread by +-20 % so a venue's tabs do not refresh together. */
export function nextDelayMs(periodSeconds: number, failures: number, random: () => number = Math.random): number {
  const base = Math.min(periodSeconds * 1000 * 2 ** Math.max(0, failures), Math.max(MAX_BACKOFF_MS, periodSeconds * 1000));
  return Math.round(base * (1 - JITTER + 2 * JITTER * random()));
}

/**
 * A failed `router.refresh()` is not retried by Next: it falls back to a full navigation (browser error page, 429 text page).
 * So the server is asked first, on a route that costs no page view, and the refresh only runs when it answers.
 */
export async function serverReachable(): Promise<boolean> {
  if (!navigator.onLine) return false;
  try {
    const response = await fetch(PROBE_PATH, { cache: 'no-store', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    return response.ok;
  } catch {
    return false;
  }
}

/** Back-off state of the error page auto-retry. It outlives the error boundary, which remounts on every failed retry. */
export const retryState = { attempts: 0, lastAt: 0 };

interface AutoRefreshProps {
  periodSeconds: number;
  /** ISO instant the server rendered the page; it changes on every successful refresh. */
  renderedAt: string;
  timeZone: string;
  locale: Locale;
  /** Dictionary text with a `{time}` placeholder. */
  label: string;
  /** The venue board shows the line in its own style. */
  className?: string;
}

/**
 * Re-renders the current server page on a timer while the tab is visible (live event pages, venue board).
 * A render time that did not change over one period counts as a failure too; both back off.
 */
export function AutoRefresh({ periodSeconds, renderedAt, timeZone, locale, label, className }: AutoRefreshProps) {
  const router = useRouter();
  const renderedRef = useRef(renderedAt);
  const failures = useRef(0);
  const sentFrom = useRef<string | null>(null);
  const lastTickAt = useRef(0);

  useEffect(() => { renderedRef.current = renderedAt; }, [renderedAt]);
  // The page rendered again: an earlier error is over, so the next one starts its retry back-off from scratch.
  useEffect(() => { retryState.attempts = 0; }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let busy = false;
    const schedule = () => {
      clearTimeout(timer);
      if (!stopped && !document.hidden) timer = setTimeout(tick, nextDelayMs(periodSeconds, failures.current));
    };
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        await run();
      } finally {
        busy = false;
      }
      schedule();
    };
    const run = async () => {
      lastTickAt.current = Date.now();
      const stale = sentFrom.current !== null && sentFrom.current === renderedRef.current;
      if (await serverReachable()) {
        if (stopped) return;
        failures.current = stale ? failures.current + 1 : 0;
        sentFrom.current = renderedRef.current;
        router.refresh();
      } else {
        failures.current += 1;
      }
    };
    const onVisibility = () => {
      clearTimeout(timer);
      if (document.hidden) return;
      // Back on screen: refresh now only when the last tick is older than half a period.
      if (Date.now() - lastTickAt.current >= periodSeconds * 500) void tick();
      else schedule();
    };
    // Network back (TV Wi-Fi, cable): try at once instead of waiting out the back-off.
    const onOnline = () => { clearTimeout(timer); if (!document.hidden) void tick(); };
    if (!document.hidden) schedule();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [periodSeconds, router]);

  return (
    <p className={className ? `result-count ${styles.line} ${className}` : `result-count ${styles.line}`} suppressHydrationWarning>
      {label.replace('{time}', formatClock(renderedAt, locale, timeZone))}
    </p>
  );
}
