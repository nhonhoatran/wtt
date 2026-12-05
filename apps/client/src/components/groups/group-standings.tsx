import type { PublicGroup } from '@kamito/shared';
import { format, type Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { ScrollRegion } from '../common/scroll-region';
import { StandingsHeadCells, StandingsRowCells } from './standings-row-cells';
import styles from './group-standings.module.css';
import pageStyles from './groups-page.module.css';

interface StandingsProps {
  group: PublicGroup;
  locale: Locale;
  t: Dictionary['groups'];
  headingId: string;
  /** "4 players" / "4 pairs"; omitted when the group is empty. */
  members: string | null;
  /** Team sub-event: "Đội" header and the rubbers column. */
  team?: boolean;
  /** Links team names to their team pages. */
  eventSlug?: string;
}

/** One group as a card: navy head with the group name and size, then the standings table. */
export function GroupStandings({ group, locale, t, headingId, members, team = false, eventSlug }: StandingsProps) {
  const caption = format(t.standings, { code: group.code });
  return (
    <>
      <div className={styles.card}>
        <div className={styles.head}>
          <h3 id={headingId} className={styles.title}>{format(t.group, { code: group.code })}</h3>
          {members && <span className={styles.members}>{members}</span>}
        </div>
        <ScrollRegion label={caption}>
          <table className={styles.table}>
            <caption className="visually-hidden">{caption}</caption>
            <thead>
              <tr><StandingsHeadCells t={t} team={team} /></tr>
            </thead>
            <tbody>
              {group.standings.map((row, i) => (
                <tr key={i} className={row.qualified ? styles.qualified : undefined}>
                  <StandingsRowCells row={row} locale={locale} t={t} team={team} eventSlug={eventSlug} />
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </div>
      {group.standings.some((row) => row.byLot) && <p className={pageStyles.note}>{t.lotNote}</p>}
    </>
  );
}
