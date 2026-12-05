import type { PublicMatchDetail, PublicTie } from '@kamito/shared';
import { format, type Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { sideName } from './side-name';
import { RubberPlayers, SlotChips, slotLabels } from './tie-rubbers-table';
import styles from './tie-rubbers-table.module.css';

type Lineups = NonNullable<PublicTie['lineups']>;

/** Order of play of both teams (letter -> player), published once the tie has started; each `<dl>` is named by its team heading (`aria-labelledby`). */
export function TieLineups({ match: m, lineups, locale, t }: { match: PublicMatchDetail; lineups: Lineups; locale: Locale; t: Dictionary }) {
  const sides = [
    { key: 'side1', id: `lineup-${m.matchNo}-side1`, name: sideName(locale, m.side1) || format(t.match.side, { n: 1 }), rows: lineups.side1 },
    { key: 'side2', id: `lineup-${m.matchNo}-side2`, name: sideName(locale, m.side2) || format(t.match.side, { n: 2 }), rows: lineups.side2 },
  ];
  return (
    <div className={styles.lineups}>
      {sides.map((side) => (
        <div key={side.key}>
          <h3 id={side.id} className={styles.lineupTeam}>{side.name}</h3>
          <dl className={styles.lineup} aria-labelledby={side.id}>
            {side.rows.map((row) => (
              <div key={row.slot} className={styles.lineupItem}>
                <dt><SlotChips labels={slotLabels([row.slot], t.match)} /></dt>
                <dd><RubberPlayers players={[row.player]} locale={locale} /></dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}
