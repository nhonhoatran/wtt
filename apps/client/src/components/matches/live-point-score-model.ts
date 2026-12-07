import type { PublicLiveScore } from '@kamito/shared';
import { nextDelayMs } from '../common/auto-refresh';

/** Poll period of an open match page (the 2 s server cache is shared, so this only sets how fresh a viewer is). */
export const LIVE_POLL_SECONDS = 3;

/** Poll only while the match is on and the tab is in front. A match that is not LIVE has no current game to show. */
export const shouldPoll = (status: string | undefined, hidden: boolean): boolean => status === 'LIVE' && !hidden;

/** The block is shown for a LIVE point-scored match that has a game in play. */
export const showsCurrentGame = (score: Pick<PublicLiveScore, 'mode' | 'status' | 'current'> | null | undefined): score is PublicLiveScore & { current: NonNullable<PublicLiveScore['current']> } =>
  score?.mode === 'POINT' && score.status === 'LIVE' && score.current !== null && score.current !== undefined;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The route's JSON, checked field by field; anything else reads as "no answer" (the poller then backs off). */
export function parseLiveScore(body: unknown): PublicLiveScore | null {
  const data = (body as { data?: unknown } | null)?.data as Partial<PublicLiveScore> | null | undefined;
  if (!data || typeof data !== 'object' || typeof data.status !== 'string' || (data.mode !== 'GAME' && data.mode !== 'POINT') || !Array.isArray(data.games) || !isNum(data.seq)) return null;
  const c = data.current;
  if (c !== null && c !== undefined && !(isNum(c.gameNo) && isNum(c.score1) && isNum(c.score2))) return null;
  return { ...(data as PublicLiveScore), current: c ?? null };
}

/** Next poll delay: the period spread by +-20 %, doubled per failure, never sooner than a server `Retry-After`. */
export function nextPollDelayMs(failures: number, retryAfterSeconds: number | null, random: () => number = Math.random): number {
  return Math.max(nextDelayMs(LIVE_POLL_SECONDS, failures, random), (retryAfterSeconds ?? 0) * 1000);
}

/** A game ended or the match left LIVE: the server-rendered score table and header are behind and the page should refresh once. */
export const needsPageRefresh = (before: PublicLiveScore, after: PublicLiveScore): boolean => before.games.length !== after.games.length || before.status !== after.status;
