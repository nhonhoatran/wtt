'use client';

import { useEffect, useState } from 'react';
import { FOLLOWED_STORAGE_KEY, browserStorage, readFollowed, refreshFollowedName, toggleFollowed } from '../../lib/followed-players';
import styles from './followed-players.module.css';

interface FollowPlayerButtonProps {
  slug: string;
  /** Name kept with the follow so the chips can show it without a fetch. */
  name: string;
  /** Constant visible text, so the accessible name equals it; the state is carried by aria-pressed and the filled style. */
  label: string;
}

/** Follow state is browser-only. The server and the first client render show "not following"; the stored state is applied after mount. */
export function FollowPlayerButton({ slug, name, label }: FollowPlayerButtonProps) {
  const [following, setFollowing] = useState(false);
  useEffect(() => {
    const sync = () => setFollowing(readFollowed(browserStorage()).some((p) => p.slug === slug));
    const onStorage = (event: StorageEvent) => { if (event.key === null || event.key === FOLLOWED_STORAGE_KEY) sync(); };
    refreshFollowedName(browserStorage(), { slug, name });
    sync();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [slug, name]);
  const toggle = () => setFollowing(toggleFollowed(browserStorage(), { slug, name }).some((p) => p.slug === slug));
  return (
    <button type="button" className={styles.follow} aria-pressed={following} onClick={toggle}>
      {following && <span aria-hidden="true">✓&nbsp;</span>}{label}
    </button>
  );
}
