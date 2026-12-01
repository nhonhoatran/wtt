import Link from 'next/link';
import type { PublicAccountMatches } from '@kamito/shared';
import { useId } from 'react';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { pickLocalized } from '../../i18n/pick-localized';
import { tableName } from '../../lib/match-display';
import { EmptyState } from '../common/empty-state';
import { FollowedPlayersChips } from '../players/followed-players-chips';
import resultStyles from '../players/player-results.module.css';
import { MatchCard } from '../matches/match-card';
import styles from './account.module.css';
import { ScheduleChangeNotes } from './schedule-change-notes';

/** LIVE and upcoming matches of the visitor's approved players, then recent results, in the server's order. `failed`: the read errored; the rest of the page still works. */
export function MyMatchesSection({ locale, t, matches }: { locale: Locale; t: Dictionary; matches: PublicAccountMatches | 'failed' }) {
  const headingId = useId();
  return (
    <>
      <section aria-labelledby={headingId} className={styles.section}>
        <h2 id={headingId} className="section-title">{t.account.matches.title}</h2>
        {matches === 'failed' ? <EmptyState text={t.account.matches.error} /> : matches.items.length === 0 ? <EmptyState text={t.account.matches.empty} /> : (
          <ul className={styles.matchGrid}>
            {matches.items.map((match) => {
              const key = `${match.event.slug}:${match.matchNo}`;
              return (
                <li key={key}>
                  <p className={resultStyles.cardEvent}>
                    <Link className="text-link" href={`/${locale}/events/${match.event.slug}`}>{pickLocalized(locale, match.event.name, match.event.nameEn)}</Link>
                  </p>
                  <MatchCard match={match} eventSlug={match.event.slug} locale={locale} timeZone={match.event.timezone} t={t} />
                  <ScheduleChangeNotes
                    itemKey={key} status={match.status} scheduledAt={match.scheduledAt} timeZone={match.event.timezone} locale={locale}
                    table={tableName(match.table, t.schedule.tableCode)} copy={t.account.matches}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <div className={styles.followedSlot}>
        <FollowedPlayersChips locale={locale} label={t.players.followedTitle} />
      </div>
    </>
  );
}
