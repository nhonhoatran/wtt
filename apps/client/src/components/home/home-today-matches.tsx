import type { PublicEventDetail, PublicMatchCard } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { NowAndNextMatches } from '../matches/now-and-next-matches';
import styles from './home-sections.module.css';

/** Home variant of the live and upcoming section: inside the page container, cards in a grid. */
export function HomeTodayMatches({ event, matches, locale, t }: { event: PublicEventDetail; matches: PublicMatchCard[]; locale: Locale; t: Dictionary }) {
  return (
    <NowAndNextMatches
      event={event}
      matches={matches}
      locale={locale}
      t={t}
      className="container"
      headingId="home-matches"
      title={t.home.matchesNow}
      link={{ href: `/${locale}/events/${event.slug}/matches`, label: t.home.allMatches }}
      listClassName={styles.matchGrid}
    />
  );
}
