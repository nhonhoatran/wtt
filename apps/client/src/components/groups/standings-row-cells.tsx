import type { ReactNode } from 'react';
import type { PublicSide } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { sideClubs } from '../matches/side-name';
import { SidePlayers } from '../players/side-players';
import styles from './group-standings.module.css';

export interface StandingsRowData {
  rank: number | null;
  side: PublicSide;
  played: number;
  won: number;
  lost: number;
  matchPoints: number;
  gamesFor: number;
  gamesAgainst: number;
  qualified: boolean;
}

/** Header cells shared by the group tables and the best-placed table; `afterName` adds a column right after the name. */
export function StandingsHeadCells({ t, afterName }: { t: Dictionary['groups']; afterName?: ReactNode }) {
  return (
    <>
      <th scope="col">{t.rank}</th>
      <th scope="col" className={styles.nameCol}>{t.player}</th>
      {afterName}
      <th scope="col" className={styles.wide}>{t.club}</th>
      <th scope="col" className={styles.wide}>{t.played}</th>
      <th scope="col" className={styles.wide}>{t.won}</th>
      <th scope="col" className={styles.wide}>{t.lost}</th>
      <th scope="col" className={styles.narrow}>{t.wonLost}</th>
      <th scope="col">{t.gameDiff}</th>
      <th scope="col">{t.points}</th>
    </>
  );
}

interface RowCellsProps {
  row: StandingsRowData;
  locale: Locale;
  t: Dictionary['groups'];
  /** Cell(s) placed right after the name, matching `StandingsHeadCells`. */
  afterName?: ReactNode;
  /** Shown under the name on phones only, for an `afterName` column that is hidden there. */
  nameExtra?: ReactNode;
}

/** Body cells of one standings row; the caller owns the `<tr>` and its qualified class. */
export function StandingsRowCells({ row, locale, t, afterName, nameExtra }: RowCellsProps) {
  const clubs = sideClubs(row.side);
  return (
    <>
      <td>
        {row.rank ?? '–'}
        {row.qualified && <span className="visually-hidden"> ({t.qualified})</span>}
      </td>
      <th scope="row" className={styles.nameCol}>
        {row.side.seed != null && <span className={styles.seed}><span className="visually-hidden">{t.seed} </span>{row.side.seed}</span>}
        <SidePlayers side={row.side} locale={locale} />
        {nameExtra && <span className={`${styles.club} ${styles.narrowClub}`}>{nameExtra}</span>}
        {clubs && <span className={`${styles.club} ${styles.narrowClub}`}>{clubs}</span>}
      </th>
      {afterName}
      <td className={`${styles.club} ${styles.wide}`}>{clubs}</td>
      <td className={styles.wide}>{row.played}</td>
      <td className={styles.wide}>{row.won}</td>
      <td className={styles.wide}>{row.lost}</td>
      <td className={styles.narrow}>{row.won}–{row.lost}</td>
      <td>{row.gamesFor}–{row.gamesAgainst}</td>
      <td className={styles.points}>{row.matchPoints}</td>
    </>
  );
}
