import Link from 'next/link';
import type { PublicPlayerUpcoming } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { pickLocalized } from '../../i18n/pick-localized';
import { EmptyState } from '../common/empty-state';
import { MatchCard } from '../matches/match-card';
import resultStyles from './player-results.module.css';
import styles from './player-upcoming-section.module.css';

/** LIVE and next scheduled matches across public events, above the results. */
export function PlayerUpcomingSection({ upcoming, locale, t }: { upcoming: PublicPlayerUpcoming; locale: Locale; t: Dictionary }) {
  return (
    <section aria-labelledby="upcoming">
      <h2 id="upcoming" className="section-title">{t.players.profile.upcoming}</h2>
      {upcoming.items.length === 0 ? <EmptyState text={t.matches.empty.upcoming} /> : (
        <ul className={styles.list}>{upcoming.items.map((match) => <li key={`${match.event.slug}:${match.matchNo}`}>
          <p className={resultStyles.cardEvent}><Link className="text-link" href={`/${locale}/events/${match.event.slug}`}>{pickLocalized(locale, match.event.name, match.event.nameEn)}</Link></p>
          <MatchCard match={match} eventSlug={match.event.slug} locale={locale} timeZone={match.event.timezone} t={t} />
        </li>)}</ul>
      )}
    </section>
  );
}
