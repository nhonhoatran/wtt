import type { PublicUnitRankingRow } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { RankMovement } from './rank-movement';
import styles from './ranking-accordion.module.css';

/** Summary content only: no link here, because a link inside a disclosure button is a nested interactive control. */
export function UnitRankingRowSummary({ row, name, locale, t }: { row: PublicUnitRankingRow; name: string; locale: Locale; t: Dictionary }) {
  const r = t.rankings;
  const kind = r.units.kinds[row.unitKind];
  return (
    <summary className={styles.summary}>
      <span className={styles.rank}>
        <span className="visually-hidden">{r.rank} </span>
        <strong>{row.rank}</strong>
      </span>
      <span className={styles.change}><RankMovement movement={row.movement} previousRank={row.previousRank} t={r} /></span>
      <span className={styles.player}>
        <span className={styles.playerText}>
          <span className={styles.name}>{name} <span className={styles.unitCode}>{row.unit.code}</span></span>
          <span className={styles.clubInline}>{kind}</span>
        </span>
      </span>
      <span className={styles.club}>{kind}</span>
      <span className={styles.count}><span className="visually-hidden">{r.units.players} </span>{row.playersCounted}</span>
      <span className={styles.points}><span className="visually-hidden">{r.points} </span><strong>{row.points.toLocaleString(locale)}</strong></span>
      <span className={styles.chevron} aria-hidden="true" />
      <span className="visually-hidden">{r.breakdown}</span>
    </summary>
  );
}
