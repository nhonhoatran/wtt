import type { PublicPlayerUnitStint } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { pickLocalized } from '../../i18n/pick-localized';
import { formatMonthYear } from '../../lib/format-date-time';
import styles from './player-results.module.css';

export function PlayerUnitHistory({ history, locale, t }: { history: PublicPlayerUnitStint[]; locale: Locale; t: Dictionary['players'] }) {
  if (history.length === 0) return null;
  return (
    <section aria-labelledby="unit-history">
      <h2 id="unit-history" className="section-title">{t.unitHistory}</h2>
      <ul className={styles.unitHistory}>
        {history.map((stint) => (
          <li key={`${stint.unit.code}-${stint.fromDate}`}>
            <span>{pickLocalized(locale, stint.unit.name, stint.unit.nameEn)}</span>
            <span className={styles.date}>{formatMonthYear(stint.fromDate, locale)} – {stint.toDate ? formatMonthYear(stint.toDate, locale) : t.present}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
