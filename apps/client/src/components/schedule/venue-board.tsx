import type { PublicSchedule } from '@kamito/shared';
import { format, type Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { pickLocalized, pickLocalizedOrNull } from '../../i18n/pick-localized';
import { sideSourceLabel } from '../../i18n/render-bracket-labels';
import { formatDay, formatMatchTime } from '../../lib/format-date-time';
import { tableName } from '../../lib/match-display';
import { AutoRefresh } from '../common/auto-refresh';
import { LiveBadge } from '../common/live-badge';
import { matchStageLabel } from '../matches/match-card';
import { MatchForecastText } from '../matches/match-forecast-text';
import { sideName } from '../matches/side-name';
import { boardLanes, type BoardRow } from './venue-board-model';
import styles from './venue-board.module.css';

/** Above this many tables the board drops the "then" row and uses smaller type so every table stays on one screen. */
export const ROOMY_MAX_TABLES = 4;

interface VenueBoardProps {
  schedule: PublicSchedule;
  sessionCode: string | null;
  locale: Locale;
  t: Dictionary;
  refresh: { periodSeconds: number; renderedAt: string };
  /** Event is ONGOING: planned times get a "Sau N trận" line. */
  ongoing: boolean;
}

interface RowProps { row: BoardRow; label: string | null; schedule: PublicSchedule; locale: Locale; t: Dictionary; ongoing: boolean }

function Row({ row, label, schedule, locale, t, ongoing }: RowProps) {
  const { match } = row;
  const live = match.status === 'LIVE';
  const meta = [format(t.bracket.match, { matchNo: match.matchNo }), pickLocalized(locale, match.subEvent.name, match.subEvent.nameEn), matchStageLabel(match, t)].join(' · ');
  return (
    <li className={styles.row}>
      {label && <span className={styles.label}>{label}</span>}
      <span className={styles.meta}>{meta}</span>
      <span className={styles.players}>
        {[match.side1, match.side2].map((side, i) => (
          <span key={i} className={styles.player}>{side ? sideName(locale, side) : sideSourceLabel(t.bracket, i === 0 ? match.side1Source : match.side2Source)}</span>
        ))}
      </span>
      <span className={styles.when}>
        {live ? (
          <>
            <LiveBadge label={t.match.status.LIVE} variant="deep" />
            {match.games1 !== null && match.games2 !== null && <strong> {match.games1}–{match.games2}</strong>}
          </>
        ) : (
          <>
            {match.scheduledAt ? <time dateTime={match.scheduledAt}>{formatMatchTime(match.scheduledAt, locale, schedule.event.timezone)}</time> : t.schedule.timePending}
            <MatchForecastText forecast={match.forecast} scheduledAt={match.scheduledAt} locale={locale} timeZone={schedule.event.timezone} t={t} className={styles.forecast} />
            {ongoing && row.matchesAhead > 0 && <span className={styles.ahead}>{format(row.matchesAhead === 1 ? t.board.afterMatch : t.board.afterMatches, { n: row.matchesAhead })}</span>}
          </>
        )}
      </span>
    </li>
  );
}

/** TV board: one card per table of the chosen session with what is on now, the next match and (few tables only) the one after. Read-only, no site chrome, no links. */
export function VenueBoard({ schedule, sessionCode, locale, t, refresh, ongoing }: VenueBoardProps) {
  const session = schedule.sessions.find((s) => s.code === sessionCode);
  const eventName = pickLocalized(locale, schedule.event.name, schedule.event.nameEn);
  const lanes = session ? boardLanes(session).filter((lane) => lane.table.matches.length > 0) : [];
  const roomy = lanes.length <= ROOMY_MAX_TABLES;
  const sessionLabel = session ? `${formatDay(session.date, locale)} · ${pickLocalizedOrNull(locale, session.name, session.nameEn) ?? session.code}` : null;
  return (
    <main id="content" data-kiosk data-density={roomy ? 'roomy' : 'compact'} className={styles.board}>
      <div className={styles.head}>
        <h1 className={styles.title}>{eventName}</h1>
        {sessionLabel && <p className={styles.session}>{t.board.title} · {sessionLabel}</p>}
        <AutoRefresh {...refresh} timeZone={schedule.event.timezone} locale={locale} label={t.common.updatedAt} className={styles.refresh} />
      </div>
      {lanes.length === 0 ? <p className={styles.empty}>{t.schedule.empty}</p> : (
        <div className={styles.grid}>
          {lanes.map((lane) => {
            const rows: [BoardRow, string | null][] = [
              ...lane.live.map((row): [BoardRow, string | null] => [row, null]),
              ...(lane.next ? [[lane.next, t.board.next] as [BoardRow, string]] : []),
              ...(roomy && lane.then ? [[lane.then, t.board.then] as [BoardRow, string]] : []),
            ];
            const id = `board-table-${lane.table.code}`;
            return (
              <section key={lane.table.code} className={styles.lane} aria-labelledby={id} data-board-table={lane.table.code}>
                <h2 id={id} className={styles.table}>{tableName(lane.table, t.schedule.tableCode)}</h2>
                {rows.length === 0 ? <p className={styles.pending}>{t.board.sessionPending}</p> : (
                  <ul className={styles.rows}>{rows.map(([row, label]) => <Row key={row.match.matchNo} row={row} label={label} schedule={schedule} locale={locale} t={t} ongoing={ongoing} />)}</ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
}
