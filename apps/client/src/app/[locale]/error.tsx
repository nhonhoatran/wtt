'use client';

import { startTransition, useEffect } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { nextDelayMs, retryState, serverReachable } from '../../components/common/auto-refresh';
import { reportClientError } from '../../components/layout/error-tracking-init';
import board from '../../components/schedule/venue-board.module.css';
import { getDictionary } from '../../i18n/get-dictionary';
import { DEFAULT_LOCALE, isLocale } from '../../i18n/locales';

/** Event pages and the venue board refresh themselves; after a render error they must come back by themselves too. */
const LIVE_PATH = /^\/(?:vi|en)\/events\/[^/]+(?:\/|$)/;
const KIOSK_PATH = /^\/(?:vi|en)\/events\/[^/]+\/board\/?$/;
const RETRY_PERIOD_SECONDS = 30;
const FORGET_AFTER_MS = 15 * 60_000;

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const { locale } = useParams<{ locale: string }>();
  const t = getDictionary(isLocale(locale) ? locale : DEFAULT_LOCALE).error;
  const live = LIVE_PATH.test(pathname);
  const kiosk = KIOSK_PATH.test(pathname);
  // Only the first error of a streak is reported: every retry brings a new error object.
  useEffect(() => { if (retryState.attempts === 0) reportClientError(error); }, [error]);
  useEffect(() => {
    if (!live) return;
    if (Date.now() - retryState.lastAt > FORGET_AFTER_MS) retryState.attempts = 0;
    let stopped = false;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(timer);
      if (!stopped && !document.hidden) timer = setTimeout(attempt, nextDelayMs(RETRY_PERIOD_SECONDS, retryState.attempts));
    };
    // router.refresh() on a dead network falls back to a full navigation, so the server is asked first.
    const attempt = async () => {
      if (busy) return;
      busy = true;
      retryState.lastAt = Date.now();
      retryState.attempts += 1;
      const reachable = await serverReachable();
      busy = false;
      if (stopped) return;
      if (!reachable) return arm();
      startTransition(() => {
        router.refresh();
        reset();
      });
    };
    const wake = () => {
      clearTimeout(timer);
      if (!document.hidden) void attempt();
    };
    arm();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [live, error, reset, router]);
  return (
    <main id="content" className={kiosk ? board.board : 'container'} data-kiosk={kiosk ? '' : undefined}>
      <h1>{t.title}</h1>
      <p>{t.body}</p>
      <button type="button" onClick={reset}>
        {t.retry}
      </button>
    </main>
  );
}
