import type { PublicEntryItem } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { ScrollRegion } from '../common/scroll-region';
import tableStyles from '../matches/match-score-table.module.css';
import { pickLocalized } from '../../i18n/pick-localized';
import { sideClubs } from '../matches/side-name';
import styles from './players.module.css';
import { SidePlayers } from './side-players';

interface EntryTableProps {
  items: PublicEntryItem[];
  locale: Locale;
  caption: string;
  t: Dictionary['players'];
  /** Name column title; "VĐV" unless the rows are teams. */
  nameTitle?: string;
  /** Team rows link to their team page in this event. */
  eventSlug?: string;
  /** Visually-hidden lead-in of the roster line under a team name ("Thành viên"). */
  rosterLabel?: string;
}

export function EntryTable({ items, locale, caption, t, nameTitle = t.name, eventSlug, rosterLabel }: EntryTableProps) {
  return (
    <ScrollRegion label={caption}>
      <table className={tableStyles.table}>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.seed}</th>
            <th scope="col" className={tableStyles.nameCol}>{nameTitle}</th>
            <th scope="col" className={tableStyles.nameCol}>{t.club}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((side, i) => (
            <tr key={i}>
              <td>{side.seed ?? ''}</td>
              <th scope="row" className={tableStyles.nameCol}><SidePlayers side={side} locale={locale} eventSlug={eventSlug} />
                {side.roster?.length ? (
                  <span className={styles.club}>
                    {rosterLabel && <span className="visually-hidden">{rosterLabel}: </span>}
                    {side.roster.map((member) => pickLocalized(locale, member.name, member.nameEn)).join(', ')}
                  </span>
                ) : null}
              </th>
              <td className={tableStyles.nameCol}>{sideClubs(side)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
