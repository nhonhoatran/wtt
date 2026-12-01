/** Followed players live only in the visitor's browser: no account, cookie or server storage. */
export const FOLLOWED_STORAGE_KEY = 'kamito.followedPlayers';
export const MAX_FOLLOWED = 20;

export interface FollowedPlayer {
  slug: string;
  name: string;
}

export type FollowStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** The browser storage, or null where it is blocked (some private modes throw on access). */
export function browserStorage(): FollowStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

const isFollowed = (value: unknown): value is FollowedPlayer =>
  typeof value === 'object' && value !== null
  && typeof (value as FollowedPlayer).slug === 'string' && (value as FollowedPlayer).slug !== ''
  && typeof (value as FollowedPlayer).name === 'string';

/** Newest first; anything unreadable (missing, malformed, foreign shape, throwing storage) is an empty list. */
export function readFollowed(storage: FollowStorage | null): FollowedPlayer[] {
  if (!storage) return [];
  try {
    const parsed: unknown = JSON.parse(storage.getItem(FOLLOWED_STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed.filter(isFollowed).filter((p) => !seen.has(p.slug) && seen.add(p.slug)).slice(0, MAX_FOLLOWED)
      .map((p) => ({ slug: p.slug, name: p.name }));
  } catch {
    return [];
  }
}

/** Rewrites the stored name of an already followed player (renames); no-op when not followed or unchanged. */
export function refreshFollowedName(storage: FollowStorage | null, player: FollowedPlayer): void {
  const current = readFollowed(storage);
  const stored = current.find((p) => p.slug === player.slug);
  if (!storage || !stored || stored.name === player.name) return;
  try {
    storage.setItem(FOLLOWED_STORAGE_KEY, JSON.stringify(current.map((p) => (p.slug === player.slug ? { slug: p.slug, name: player.name } : p))));
  } catch {
    // Storage blocked or full: the old name stays, which is harmless.
  }
}

/** Follows or unfollows; a new follow goes first and pushes the oldest out beyond the cap. Returns the list now stored. */
export function toggleFollowed(storage: FollowStorage | null, player: FollowedPlayer): FollowedPlayer[] {
  const current = readFollowed(storage);
  const next = current.some((p) => p.slug === player.slug)
    ? current.filter((p) => p.slug !== player.slug)
    : [{ slug: player.slug, name: player.name }, ...current].slice(0, MAX_FOLLOWED);
  if (!storage) return current;
  try {
    storage.setItem(FOLLOWED_STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return current;
  }
}
