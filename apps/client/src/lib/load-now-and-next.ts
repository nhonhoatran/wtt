import type { PublicMatchCard } from '@kamito/shared';
import { getMatches } from './public-data';

export const NO_MATCHES: PublicMatchCard[] = [];

/**
 * Live matches first, then upcoming ones, cut to `limit`. Same query strings as the matches tab, so all
 * pages share one cache entry per state; a failed list counts as empty. `limit` may still be loading
 * (the event page reads it from the home content) so the two list fetches start without waiting for it.
 */
export async function loadNowAndNext(slug: string, limit: number | PromiseLike<number>): Promise<PublicMatchCard[]> {
  const [live, upcoming, max] = await Promise.all([
    getMatches(slug, '?state=live', false).catch(() => null),
    getMatches(slug, '?state=upcoming', false).catch(() => null),
    limit,
  ]);
  return [...(live?.items ?? NO_MATCHES), ...(upcoming?.items ?? NO_MATCHES)].slice(0, max);
}
