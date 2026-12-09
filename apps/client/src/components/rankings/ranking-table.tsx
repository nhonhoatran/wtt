import type { PublicRankingListInfo, PublicRankingRow } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { rankingScoreLabels } from '../../i18n/ranking-score-labels';
import { ScrollRegion } from '../common/scroll-region';
import { PlayerIdentity } from '../players/player-identity';
import { RankMovement } from './rank-movement';
import styles from './rankings.module.css';

/** Compact top-N table for the overview cards; the full list uses RankingAccordionList. */
export function RankingTable({ items, caption, locale, t, method }: { items: PublicRankingRow[]; caption: string; locale: Locale; t: Dictionary; method?: PublicRankingListInfo['method'] }) {
  return (
    <ScrollRegion label={caption}>
      <table className={styles.table}>
        <caption className="visually-hidden">{caption}</caption>
        <thead><tr>
          <th scope="col">{t.rankings.rank}</th>
          <th scope="col" className={styles.playerCol}>{t.rankings.player}</th>
          <th scope="col">{rankingScoreLabels(t.rankings, method).score}</th>
        </tr></thead>
        <tbody>{items.map((row, i) => (
          <tr key={row.rank + ':' + i}>
            <td className={styles.rankCell}><strong>{row.rank}</strong><RankMovement movement={row.movement} previousRank={row.previousRank} t={t.rankings} /></td>
            <th scope="row" className={styles.playerCol}><PlayerIdentity player={row.player} locale={locale} /></th>
            <td className={styles.pointsCell}><strong>{row.points.toLocaleString(locale)}</strong></td>
          </tr>
        ))}</tbody>
      </table>
    </ScrollRegion>
  );
}
