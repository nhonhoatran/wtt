import { serverEnv } from './server-env';

/** `none` = never cached (pages driven by a free-text search). `live` = the point-by-point score polled by every open match page. */
export type CachePolicy = 'standard' | 'matchday' | 'live' | 'none';

/** Shared by all viewers: one API read per match per period, however many phones poll. No tags: a game end must not be the only thing that refreshes it. */
export const LIVE_SCORE_TTL_SECONDS = 2;

/**
 * Tag revalidation is the main refresh path; the TTL is only the fallback when a revalidate call is lost.
 * Pages whose content changes during play (draws, matches) use the short matchday TTL.
 */
export function revalidateSeconds(policy: Exclude<CachePolicy, 'none'>): number {
  if (policy === 'live') return LIVE_SCORE_TTL_SECONDS;
  return policy === 'matchday' ? serverEnv.matchdayRevalidateSeconds() : serverEnv.publicRevalidateSeconds();
}
