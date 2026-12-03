import type { PublicMatchDetail, PublicPlayerName, PublicTie, PublicTieRubber } from '@kamito/shared';
import { format, type Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { MATCH_STATUS_PILL, NO_VALUE, gamesTotalText } from '../../lib/match-display';
import { ScrollRegion } from '../common/scroll-region';
import { StatusPill, type StatusPillVariant } from '../common/status-pill';
import { SidePlayers } from '../players/side-players';
import tableStyles from './match-score-table.module.css';
import { sideName } from './side-name';
import styles from './tie-rubbers-table.module.css';

/** Order letters of one side in one rubber; a free doubles pair (D1/D2) reads as one "Đôi" chip. */
export const slotLabels = (slots: string[], t: Dictionary['match']): string[] =>
  slots.length > 0 && slots.every((s) => /^D\d$/.test(s)) ? [t.doublesSlot] : slots;

export function SlotChips({ labels }: { labels: string[] }) {
  return <>{labels.map((label) => <span key={label} className={styles.slot}>{label}</span>)}</>;
}

/** Public players of one side of a rubber, profile links as on any other side. */
export function RubberPlayers({ players, locale }: { players: PublicPlayerName[]; locale: Locale }) {
  return <SidePlayers side={{ seed: null, quota: null, players, team: null }} locale={locale} />;
}

function stateLabel(r: PublicTieRubber, t: Dictionary): { variant: StatusPillVariant; label: string } {
  if (r.state === 'NOT_PLAYED') return { variant: 'completed', label: t.match.notPlayed };
  return { variant: MATCH_STATUS_PILL[r.state], label: t.bracket.status[r.state] };
}

function SideCell({ slots, players, won, locale, t }: { slots: string[]; players: PublicPlayerName[]; won: boolean; locale: Locale; t: Dictionary }) {
  return (
    <td className={tableStyles.nameCol}>
      {won && <span className="visually-hidden">{t.bracket.winner}: </span>}
      <SlotChips labels={slotLabels(slots, t.match)} />
      {/* Bold on the inner span: `.table .nameCol` sets the cell's own weight to 400. */}
      {players.length > 0 && <span className={won ? styles.won : undefined}><RubberPlayers players={players} locale={locale} /></span>}
    </td>
  );
}

/** Rubbers of a tie: number, both sides (letters, then players once the tie has started), games won, state. */
export function TieRubbersTable({ match: m, tie, locale, t }: { match: PublicMatchDetail; tie: PublicTie; locale: Locale; t: Dictionary }) {
  const caption = t.match.rubbers;
  const head = (i: 1 | 2) => sideName(locale, i === 1 ? m.side1 : m.side2) || format(t.match.side, { n: i });
  // Players are named only with a public order of play, whatever the rubbers carry (the API empties both before the start).
  const reveal = tie.lineups !== null;
  return (
    <ScrollRegion label={caption}>
      <table className={tableStyles.table}>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.match.rubberColumn}</th>
            <th scope="col" className={tableStyles.nameCol}>{head(1)}</th>
            <th scope="col">{t.matches.table.score}</th>
            <th scope="col" className={tableStyles.nameCol}>{head(2)}</th>
            <th scope="col">{t.matches.table.status}</th>
          </tr>
        </thead>
        <tbody>
          {tie.rubbers.map((r) => {
            const played = r.state === 'LIVE' || r.state === 'OFFICIAL';
            const pill = stateLabel(r, t);
            const rt = r.resultType;
            const result = rt === 'WALKOVER' || rt === 'RETIRED' || rt === 'DISQUALIFIED' ? t.bracket.result[rt] : null;
            return (
              <tr key={r.number}>
                <th scope="row">{format(t.match.rubberNo, { n: r.number })}</th>
                <SideCell slots={r.side1Slots} players={reveal ? r.side1Players : []} won={r.winnerSide === 1} locale={locale} t={t} />
                <td>
                  <span className={styles.score}>{played ? gamesTotalText(r.games1, r.games2, ' – ') : <span aria-hidden="true">{NO_VALUE}</span>}</span>
                  {played && r.games.length > 0 && <span className={styles.games}>{r.games.map((g) => `${g.score1}-${g.score2}`).join(', ')}</span>}
                </td>
                <SideCell slots={r.side2Slots} players={reveal ? r.side2Players : []} won={r.winnerSide === 2} locale={locale} t={t} />
                <td>
                  <StatusPill variant={pill.variant} label={pill.label} />
                  {result && <span className={styles.games}>{result}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
