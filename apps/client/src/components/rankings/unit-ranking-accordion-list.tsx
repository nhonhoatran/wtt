import type { PublicUnitRankingRow } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { pickLocalized } from '../../i18n/pick-localized';
import { UnitContributorsPanel } from './unit-contributors-panel';
import { UnitRankingRowSummary } from './unit-ranking-row-summary';
import styles from './ranking-accordion.module.css';

/** One native disclosure per unit: opens without JavaScript and keeps the contributing players in the HTML. */
export function UnitRankingAccordionList({ items, label, locale, t }: { items: PublicUnitRankingRow[]; label: string; locale: Locale; t: Dictionary }) {
  const r = t.rankings;
  return (
    <div className={styles.board}>
      <div className={styles.head} aria-hidden="true">
        <span>{r.rank}</span>
        <span>{r.change}</span>
        <span className={styles.headPlayer}>{r.units.unit}</span>
        <span className={styles.headClub}>{r.units.kind}</span>
        <span className={styles.headCount}>{r.units.players}</span>
        <span>{r.points}</span>
        <span />
      </div>
      <ol className={styles.list} aria-label={label}>
        {items.map((row, i) => {
          const name = pickLocalized(locale, row.unit.name, row.unit.nameEn);
          return (
            <li key={`${row.rank}:${i}`} className={styles.item}>
              <details className={styles.row}>
                <UnitRankingRowSummary row={row} name={name} locale={locale} t={t} />
                <UnitContributorsPanel row={row} name={name} locale={locale} t={t} />
              </details>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
