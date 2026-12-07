'use client';

import type { PublicLiveScore } from '@kamito/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { needsPageRefresh, nextPollDelayMs, parseLiveScore, shouldPoll, showsCurrentGame } from './live-point-score-model';
import styles from './live-point-score.module.css';

const POLL_TIMEOUT_MS = 5000;

export interface LivePointScoreLabels {
  /** Dictionary text with an `{n}` placeholder ("Ván {n}"). */
  gameLabel: string;
  updating: string;
  /** Spoken score, with `{a}` and `{b}` placeholders ("{a} đến {b}"): the dash alone reads as nothing. */
  scoreTo: string;
  umpireScoring: string;
}

interface LivePointScoreProps {
  slug: string;
  matchNo: number;
  initial: PublicLiveScore;
  labels: LivePointScoreLabels;
}

/** The markup alone, so it renders the same on the server and in a unit test. The score is a polite live region. */
export function LivePointScoreView({ score, labels, updating = false }: { score: PublicLiveScore; labels: LivePointScoreLabels; updating?: boolean }) {
  if (!showsCurrentGame(score)) return null;
  const { gameNo, score1, score2 } = score.current;
  return (
    <section className={styles.block} aria-label={labels.umpireScoring} data-testid="live-point-score">
      <p className={styles.eyebrow}>{labels.umpireScoring}</p>
      <p className={styles.game}>{labels.gameLabel.replace('{n}', String(gameNo))}</p>
      <p className={styles.score} aria-live="polite" aria-atomic="true">
        <span className="visually-hidden">{labels.scoreTo.replace('{a}', String(score1)).replace('{b}', String(score2))}</span>
        <span aria-hidden="true">{score1}</span>
        <span aria-hidden="true">–</span>
        <span aria-hidden="true">{score2}</span>
      </p>
      <p className={styles.status}>{updating ? labels.updating : ''}</p>
    </section>
  );
}

/** Polls the live route about every 3 s while the page is in front and the match is LIVE; it stops on any other status. */
export function LivePointScore({ slug, matchNo, initial, labels }: LivePointScoreProps) {
  const router = useRouter();
  const [score, setScore] = useState(initial);
  const [updating, setUpdating] = useState(false);
  const latest = useRef(initial);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let failures = 0;
    let retryAfter: number | null = null;
    let busy = false;
    let inFlight: AbortController | undefined;
    const schedule = () => {
      clearTimeout(timer);
      if (!stopped && shouldPoll(latest.current.status, document.hidden)) timer = setTimeout(() => void poll(), nextPollDelayMs(failures, retryAfter));
    };
    const poll = async () => {
      if (busy) return;
      busy = true;
      // Own controller and timer: AbortSignal.any / timeout are missing on older iOS.
      const controller = new AbortController();
      inFlight = controller;
      const deadline = setTimeout(() => controller.abort(), POLL_TIMEOUT_MS);
      try {
        const response = await fetch(`/api/live/${encodeURIComponent(slug)}/${matchNo}`, { cache: 'no-store', signal: controller.signal });
        retryAfter = Number(response.headers.get('retry-after')) || null;
        const next = response.ok ? parseLiveScore(await response.json()) : null;
        if (stopped) return;
        if (!next) throw new Error('live score unavailable');
        failures = 0;
        retryAfter = null;
        setUpdating(false);
        if (needsPageRefresh(latest.current, next)) router.refresh();
        latest.current = next;
        setScore(next);
      } catch {
        if (stopped) return;
        failures += 1;
        setUpdating(true);
      } finally {
        clearTimeout(deadline);
        busy = false;
      }
      schedule();
    };
    const onVisibility = () => {
      clearTimeout(timer);
      if (shouldPoll(latest.current.status, document.hidden)) void poll();
    };
    schedule();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      clearTimeout(timer);
      inFlight?.abort();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [slug, matchNo, router]);

  return <LivePointScoreView score={score} labels={labels} updating={updating} />;
}
