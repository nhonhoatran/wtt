import { currentGameOf, decided, finishedGames, liveGameState } from '@kamito/competition-engine';
import { LIVE_RECENT_KEYS_MAX } from '@kamito/shared';
import type { LoggedPoint } from './live-point-log.js';
import { isPendingWalkover, resolveMatchFormat, type MatchDetailRow } from '../matches/match-result-view.js';
import type { AdminLiveState, LiveScoringMode } from '@kamito/shared';
import { tieFormatOf } from '../match-results/tie-guards.js';

/** Match states that can still take points (before the sides, scope and decided checks). */
export const openForPoints = (m: Pick<MatchDetailRow, 'status' | 'resultType' | 'isVoided'>) =>
  (m.status === 'SCHEDULED' || m.status === 'LIVE') && m.resultType !== 'BYE' && !m.isVoided;

/** The phone's view: finished games from the `Game` rows, the game in play from the log. */
export function buildLiveState(m: MatchDetailRow, mode: LiveScoringMode, log: readonly LoggedPoint[], mayWrite: boolean, lockAfterFinish = false): AdminLiveState {
  const format = resolveMatchFormat(m);
  const games = finishedGames(m.games, format);
  const { decided: isDecided } = decided(games, format);
  const open = openForPoints(m);
  const next = open ? currentGameOf(games, format) : null;
  const state = next && liveGameState(log, next.gameNo, format);
  const ready = Boolean(m.side1EntryId && m.side2EntryId) && !isPendingWalkover(m) && tieFormatOf(m) === null;
  return {
    mode,
    status: m.status,
    version: m.version,
    format,
    games: games.map((g, i) => ({ number: i + 1, score1: g.score1, score2: g.score2 })),
    current: next && state ? { gameNo: next.gameNo, score1: state.score1, score2: state.score2 } : null,
    lastSeq: log.reduce((max, e) => Math.max(max, e.seq), 0),
    decided: isDecided,
    // Lets a phone tell which of its queued taps the server already holds (a lost answer, a reload) instead of counting them twice.
    recentKeys: log.filter((e) => !e.clientKey.startsWith('desk:')).slice(-LIVE_RECENT_KEYS_MAX).map((e) => e.clientKey),
    // A decided match still takes UNDO (a mistaken last tap), so `decided` tells the phone to hide the point buttons.
    canEnter: mode === 'POINT' && mayWrite && ready && open,
    // Live stamp, so the phone follows a finish or undo made elsewhere; the lock flag mirrors the setting (default off = taps still accepted).
    finishedAt: m.finishedAt?.toISOString() ?? null,
    ...(lockAfterFinish && { lockedAfterFinish: true }),
  };
}
