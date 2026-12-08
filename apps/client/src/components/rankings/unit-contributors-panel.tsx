import Link from 'next/link';
import type { PublicUnitRankingRow } from '@kamito/shared';
import { format, type Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { pickLocalized } from '../../i18n/pick-localized';
import styles from './ranking-accordion.module.css';

/** Players behind one unit total: a real table; players outside the unit rule stay visible and say so. */
export function UnitContributorsPanel({ row, name, locale, t }: { row: PublicUnitRankingRow; name: string; locale: Locale; t: Dictionary }) {
  const r = t.rankings;
  const title = format(r.units.contributorsTitle, { name });
  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}>
        <h3 className={styles.panelTitle}>{title}</h3>
      </div>
      {row.contributors.length === 0 ? <p className={styles.note}>{r.noBreakdown}</p> : (
        <table className={styles.breakdown}>
          <caption className="visually-hidden">{title}</caption>
          <thead><tr>
            <th scope="col">{r.player}</th>
            <th scope="col" className={styles.wideCol}>{r.units.results}</th>
            <th scope="col" className={styles.pointsCol}>{r.points}</th>
            <th scope="col" className={styles.wideCol}>{r.units.counted}</th>
          </tr></thead>
          <tbody>{row.contributors.map((c, i) => {
            const player = pickLocalized(locale, c.player.name, c.player.nameEn);
            return (
              <tr key={i} className={c.counted ? undefined : styles.notCounted}>
                <th scope="row">
                  {c.player.slug ? <Link className="text-link" href={`/${locale}/players/${c.player.slug}`}>{player}</Link> : player}
                  <span className={styles.meta}>{[format(r.units.resultsCount, { n: c.results }), c.counted ? null : r.units.notCounted].filter(Boolean).join(' · ')}</span>
                </th>
                <td className={styles.wideCol}>{c.results}</td>
                <td className={styles.pointsCol}>{c.points.toLocaleString(locale)}</td>
                <td className={styles.wideCol}>{c.counted ? r.units.counted : r.units.notCounted}</td>
              </tr>
            );
          })}
          {row.hiddenContributors > 0 && (
            <tr><th scope="row" colSpan={4} className={styles.notCounted}>{format(r.units.more, { n: row.hiddenContributors })}</th></tr>
          )}</tbody>
          <tfoot><tr>
            <th scope="row">{r.total}</th>
            <td className={styles.wideCol} />
            <td className={`${styles.pointsCol} ${styles.total}`}>{row.points.toLocaleString(locale)}</td>
            <td className={styles.wideCol} />
          </tr></tfoot>
        </table>
      )}
    </div>
  );
}
