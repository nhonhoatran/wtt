import Link from 'next/link';
import type { PublicRankingRow } from '@kamito/shared';
import { format, type Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { pickLocalized } from '../../i18n/pick-localized';
import { formatFullDate } from '../../lib/format-date-time';
import styles from './ranking-accordion.module.css';

interface PanelProps {
  row: PublicRankingRow;
  name: string;
  locale: Locale;
  t: Dictionary;
}

/** ELO period of one player: the rating change per event, newest first (same table structure as the points panel). */
export function EloBreakdownPanel({ row, name, locale, t }: PanelProps) {
  const r = t.rankings;
  const title = format(r.elo.breakdownTitle, { name });
  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}>
        <h3 className={styles.panelTitle}>{title}</h3>
        {row.player.slug && <Link className={styles.profileLink} href={`/${locale}/players/${row.player.slug}`}>{r.viewProfile}<span aria-hidden="true"> →</span></Link>}
      </div>
      {row.breakdown.length === 0 ? <p className={styles.note}>{r.elo.noBreakdown}</p> : (
        <table className={styles.breakdown}>
          <caption className="visually-hidden">{title}</caption>
          <thead><tr>
            <th scope="col">{r.event}</th>
            <th scope="col" className={styles.wideCol}>{r.tier}</th>
            <th scope="col" className={styles.wideCol}>{r.elo.date}</th>
            <th scope="col" className={styles.pointsCol}>{r.elo.change}</th>
          </tr></thead>
          <tbody>{row.breakdown.map((item, i) => {
            const eventName = item.eventName ? pickLocalized(locale, item.eventName, item.eventNameEn) : r.manual;
            const date = formatFullDate(item.earnedAt, locale);
            const record = item.matches !== undefined && item.wins !== undefined ? format(r.elo.record, { wins: item.wins, matches: item.matches }) : null;
            return (
              <tr key={i}>
                <th scope="row">
                  {item.eventName && item.eventSlug ? <Link className="text-link" href={`/${locale}/events/${item.eventSlug}`}>{eventName}</Link> : eventName}
                  <span className={styles.meta}>{[item.eventTypeCode, date, record].filter(Boolean).join(' · ')}</span>
                </th>
                <td className={styles.wideCol}>{item.eventTypeCode ? <span className={styles.tier}>{item.eventTypeCode}</span> : '–'}</td>
                <td className={`${styles.wideCol} ${styles.date}`}><time dateTime={item.earnedAt}>{date}</time></td>
                <td className={styles.pointsCol}>{item.points.toLocaleString(locale, { signDisplay: 'exceptZero' })}</td>
              </tr>
            );
          })}</tbody>
          <tfoot><tr>
            <th scope="row">{r.elo.current}</th>
            <td className={styles.wideCol} />
            <td className={styles.wideCol} />
            <td className={`${styles.pointsCol} ${styles.total}`}>{row.points.toLocaleString(locale)}</td>
          </tr></tfoot>
        </table>
      )}
    </div>
  );
}
