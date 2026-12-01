'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { FOLLOWED_STORAGE_KEY, browserStorage, readFollowed, type FollowedPlayer } from '../../lib/followed-players';
import type { Locale } from '../../i18n/locales';
import styles from './followed-players.module.css';

/** Chips linking to the profiles the visitor follows in this browser; nothing at all while the list is empty. */
export function FollowedPlayersChips({ locale, label }: { locale: Locale; label: string }) {
  const [followed, setFollowed] = useState<FollowedPlayer[]>([]);
  useEffect(() => {
    const read = () => setFollowed(readFollowed(browserStorage()));
    const onStorage = (event: StorageEvent) => { if (event.key === null || event.key === FOLLOWED_STORAGE_KEY) read(); };
    read();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  if (followed.length === 0) return null;
  return (
    <section aria-labelledby="followed-players">
      <h2 id="followed-players" className="result-count">{label}</h2>
      <ul className={styles.chips}>
        {followed.map((player) => (
          <li key={player.slug} className={styles.chip}>
            <Link className={styles.chipLink} href={`/${locale}/players/${player.slug}`}>{player.name}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
