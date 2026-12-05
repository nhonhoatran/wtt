import type { PublicPlayerUnitStint } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { pickLocalized } from '../../i18n/pick-localized';
import styles from './player-results.module.css';

/** "2026-03-01" -> "03/2026". */
const monthYear = (date: string) => `${date.slice(5, 7)}/${date.slice(0, 4)}`;

export function PlayerUnitHistory({ history, locale, t }: { history: PublicPlayerUnitStint[]; locale: Locale; t: Dictionary['players'] }) {
  if (history.length === 0) return null;
  return (
    <section aria-labelledby="unit-history">
      <h2 id="unit-history" className="section-title">{t.unitHistory}</h2>
      <ul className={styles.unitHistory}>
        {history.map((stint) => (
          <li key={`${stint.unit.code}-${stint.fromDate}`}>
            <span>{pickLocalized(locale, stint.unit.name, stint.unit.nameEn)}</span>
            <span className={styles.date}>{monthYear(stint.fromDate)} – {stint.toDate ? monthYear(stint.toDate) : t.present}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
