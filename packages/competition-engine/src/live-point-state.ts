import { checkGame, gamesToWin, type GameScore, type ScoreFormat } from './match-score-validator.js';

/** One row of the point log as the reducer reads it. UNDO rows only mark their target (`undone`), they carry no score. */
export interface PointLogEntry {
  seq: number;
  gameNo: number;
  kind: 'POINT' | 'UNDO' | 'SET';
  side?: number | null;
  score1?: number | null;
  score2?: number | null;
  /** The row was cancelled by an UNDO. */
  undone?: boolean;
}

export interface LiveGameState {
  gameNo: number;
  score1: number;
  score2: number;
  /** Highest seq of any row in the log (0 when empty); the phone sends it back as `expectedSeq`. */
  lastSeq: number;
  /** The score is a finished legal game. */
  gameOver: boolean;
  winner: 1 | 2 | null;
}

const live = (e: PointLogEntry) => !e.undone && e.kind !== 'UNDO';

function finish(gameNo: number, score1: number, score2: number, lastSeq: number, format: ScoreFormat): LiveGameState {
  const gameOver = checkGame({ score1, score2 }, format, gameNo) === null;
  return { gameNo, score1, score2, lastSeq, gameOver, winner: gameOver ? (score1 > score2 ? 1 : 2) : null };
}

/**
 * Score of game `gameNo`: the latest live SET is the baseline (else 0-0), then every live POINT after it.
 * Rows of other games and undone rows are ignored; `lastSeq` covers the whole log.
 */
export function liveGameState(entries: readonly PointLogEntry[], gameNo: number, format: ScoreFormat): LiveGameState {
  const lastSeq = entries.reduce((max, e) => Math.max(max, e.seq), 0);
  const own = entries.filter((e) => e.gameNo === gameNo && live(e)).sort((a, b) => a.seq - b.seq);
  const baseIndex = own.map((e) => e.kind).lastIndexOf('SET');
  const base = baseIndex >= 0 ? own[baseIndex]! : null;
  let score1 = base?.score1 ?? 0;
  let score2 = base?.score2 ?? 0;
  for (const e of own.slice(baseIndex + 1)) {
    if (e.side === 1) score1 += 1;
    else if (e.side === 2) score2 += 1;
  }
  return finish(gameNo, score1, score2, lastSeq, format);
}

export interface LivePointAction {
  action: 'POINT' | 'SET';
  side?: number;
  score1?: number;
  score2?: number;
}

/** The phone's optimistic view of one more POINT or SET; a game that is already over stays as it is. UNDO needs the log, so it is not handled here. */
export function applyItem(state: LiveGameState, item: LivePointAction, format: ScoreFormat): LiveGameState {
  const lastSeq = state.lastSeq + 1;
  if (item.action === 'SET') return finish(state.gameNo, item.score1 ?? 0, item.score2 ?? 0, lastSeq, format);
  if (state.gameOver) return state;
  return finish(state.gameNo, state.score1 + (item.side === 1 ? 1 : 0), state.score2 + (item.side === 2 ? 1 : 0), lastSeq, format);
}

/** Leading finished legal games of a saved list; a trailing game still in play is not one of them. */
export function finishedGames<T extends GameScore>(games: readonly T[], format: ScoreFormat): T[] {
  const end = games.findIndex((g, i) => checkGame(g, format, i + 1) !== null);
  return end === -1 ? [...games] : games.slice(0, end);
}

/** The match is decided once one side has won ceil(bestOf/2) finished games. */
export function decided(games: readonly GameScore[], format: ScoreFormat): { decided: boolean; winner: 1 | 2 | null } {
  const need = gamesToWin(format);
  const won = { 1: 0, 2: 0 };
  for (const g of finishedGames(games, format)) won[g.score1 > g.score2 ? 1 : 2] += 1;
  const winner = won[1] >= need ? 1 : won[2] >= need ? 2 : null;
  return { decided: winner !== null, winner };
}

/** Game in play after the saved games: number and the saved partial score (0-0 when none). Null once the match is decided. */
export function currentGameOf(games: readonly GameScore[], format: ScoreFormat): { gameNo: number; score1: number; score2: number } | null {
  if (decided(games, format).decided) return null;
  const done = finishedGames(games, format);
  const partial = games[done.length];
  return { gameNo: done.length + 1, score1: partial?.score1 ?? 0, score2: partial?.score2 ?? 0 };
}

/**
 * A score the umpire may set as the game in play: legal so far and not stuck. Stuck = one more point would overrun
 * the game end (possible with win-by-1, e.g. 11-11), so points could never finish the game. A finished game is accepted.
 */
export function isPlayableScore(game: GameScore, format: ScoreFormat, gameNo: number): boolean {
  const issue = checkGame(game, format, gameNo);
  if (issue === null) return true;
  if (issue.code === 'GAME_SCORE_INVALID' || issue.code === 'GAME_OVERRUN') return false;
  return [{ score1: game.score1 + 1, score2: game.score2 }, { score1: game.score1, score2: game.score2 + 1 }].every((next) => checkGame(next, format, gameNo)?.code !== 'GAME_OVERRUN');
}
