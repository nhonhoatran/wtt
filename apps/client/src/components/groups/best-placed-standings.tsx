import type { PublicBestPlaced } from '@kamito/shared';
import { format, type Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { ScrollRegion } from '../common/scroll-region';
import { StandingsHeadCells, StandingsRowCells } from './standings-row-cells';
import styles from './group-standings.module.css';
import pageStyles from './groups-page.module.css';

interface BestPlacedProps {
  bestPlaced: PublicBestPlaced;
  /** Players per group differ, so rows are compared per match. */
  mixedSizes: boolean;
  locale: Locale;
  t: Dictionary['groups'];
  headingId: string;
}

/** Cross-group table of the best n-th placed sides: last card of the groups grid. Marks appear only once the ranking is final. */
export function BestPlacedStandings({ bestPlaced, mixedSizes, locale, t, headingId }: BestPlacedProps) {
  const { place, rows, final } = bestPlaced;
  const bp = t.bestPlaced;
  const title = place === 2 ? bp.titleSecond : format(bp.titleN, { place });
  const notes = [mixedSizes && bp.mixedSizes, final && rows.some((r) => r.byLot) && bp.byLot].filter((n): n is string => !!n);
  return (
    <section aria-labelledby={headingId} className={pageStyles.group}>
      {!final && <p className={pageStyles.note}>{bp.provisional}</p>}
      <div className={styles.card}>
        <div className={styles.head}>
          <h3 id={headingId} className={styles.title}>{title}</h3>
          <span className={styles.members}>{format(bp.slots, { n: bestPlaced.slots })}</span>
        </div>
        <ScrollRegion label={title}>
          <table className={styles.table}>
            <caption className="visually-hidden">{title}</caption>
            <thead>
              <tr><StandingsHeadCells t={t} afterName={<th scope="col" className={styles.wide}>{bp.group}</th>} /></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.group}-${row.rank}`} className={final && row.qualified ? styles.qualified : undefined}>
                  <StandingsRowCells row={{ ...row, qualified: final && row.qualified, byLot: final && row.byLot }} locale={locale} t={t} afterName={<td className={styles.wide}>{row.group}</td>} nameExtra={format(t.group, { code: row.group })} />
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </div>
      {notes.map((note) => <p key={note} className={pageStyles.note}>{note}</p>)}
    </section>
  );
}
