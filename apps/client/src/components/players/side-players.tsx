import { Fragment } from 'react';
import Link from 'next/link';
import type { PublicSide } from '@kamito/shared';
import type { Locale } from '../../i18n/locales';
import { pickLocalized } from '../../i18n/pick-localized';
import styles from './players.module.css';

interface SidePlayersProps {
  side: PublicSide;
  locale: Locale;
  /** Links a team side to its team page; without it the team name is plain text. */
  eventSlug?: string;
}

/** A pair keeps an individual profile link for each public player; a team side shows its team name. */
export function SidePlayers({ side, locale, eventSlug }: SidePlayersProps) {
  if (side.team) {
    const name = pickLocalized(locale, side.team.name, side.team.nameEn);
    return eventSlug ? <Link className={styles.inlineLink} href={`/${locale}/events/${eventSlug}/teams/${side.team.slug}`}>{name}</Link> : <>{name}</>;
  }
  return <>{side.players.map((player, i) => <Fragment key={i}>
    {i > 0 && ' / '}
    {player.slug ? <Link className={styles.inlineLink} href={`/${locale}/players/${player.slug}`}>{pickLocalized(locale, player.name, player.nameEn)}</Link> : pickLocalized(locale, player.name, player.nameEn)}
  </Fragment>)}</>;
}
