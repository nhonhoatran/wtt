import { applyItem, checkGame, decided, isPlayableScore, type GameScore, type LiveGameState, type ScoreFormat } from '@kamito/competition-engine';
import type { AdminLiveState, LiveCurrentGame } from '@kamito/shared';
import type { QueuedPoint } from './live-point-queue-storage.ts';

/** What the phone shows: the server's state with every queued tap applied by the same reducer the server uses. */
export interface LiveView {
  games: GameScore[];
  /** The game in play; null once the match is decided. */
  current: LiveCurrentGame | null;
  lastSeq: number;
  decided: boolean;
  /** An UNDO of a point the server already holds is queued: the result is known only after it is sent. */
  uncertain: boolean;
  /** The game in play already has a finished score that no game row holds; only a SET (edit game) repairs it. */
  needsSet: boolean;
  gamesWon: [number, number];
}

interface Snapshot {
  games: GameScore[];
  cur: LiveGameState | null;
}

const toGames = (games: readonly GameScore[]): GameScore[] => games.map((game) => ({ score1: game.score1, score2: game.score2 }));

function won(games: readonly GameScore[]): [number, number] {
  return [games.filter((g) => g.score1 > g.score2).length, games.filter((g) => g.score2 > g.score1).length];
}

function startOf(state: AdminLiveState): LiveGameState | null {
  const c = state.current;
  if (!c) return null;
  return { gameNo: c.gameNo, score1: c.score1, score2: c.score2, lastSeq: state.lastSeq, gameOver: checkGame(c, state.format, c.gameNo) === null, winner: null };
}

/** UNDO of a queued tap restores the earlier view; UNDO of a tap only the server holds cannot be shown yet (`uncertain`). */
export function foldView(state: AdminLiveState, queue: readonly QueuedPoint[]): LiveView {
  const { format } = state;
  let games = toGames(state.games);
  let cur = startOf(state);
  let seq = state.lastSeq;
  let uncertain = false;
  const history: Snapshot[] = [];
  for (const item of queue) {
    if (item.action === 'UNDO') {
      seq += 1;
      const before = history.pop();
      if (before) ({ games, cur } = before);
      else uncertain = true;
      continue;
    }
    // A tap on a decided match or a game that is only waiting for a SET is never queued; a stale one is skipped.
    if (!cur || (cur.gameOver && item.action === 'POINT')) continue;
    seq += 1;
    history.push({ games, cur });
    const next = applyItem({ ...cur, lastSeq: seq - 1 }, { action: item.action === 'SET' ? 'SET' : 'POINT', side: item.side, score1: item.score1, score2: item.score2 }, format);
    if (!next.gameOver) {
      cur = next;
      continue;
    }
    games = [...games, { score1: next.score1, score2: next.score2 }];
    cur = decided(games, format).decided ? null : { gameNo: next.gameNo + 1, score1: 0, score2: 0, lastSeq: seq, gameOver: false, winner: null };
  }
  return {
    games,
    current: cur ? { gameNo: cur.gameNo, score1: cur.score1, score2: cur.score2 } : null,
    lastSeq: seq,
    decided: cur === null,
    uncertain,
    needsSet: cur?.gameOver === true,
    gamesWon: won(games),
  };
}

export type TapBlock = 'closed' | 'decided' | 'needs-set' | 'uncertain';

/** Why a tap would be refused, or null when the buttons may work. */
export function tapBlock(state: AdminLiveState, view: LiveView): TapBlock | null {
  if (!state.canEnter || state.status === 'OFFICIAL') return 'closed';
  if (view.decided) return 'decided';
  if (view.needsSet) return 'needs-set';
  if (view.uncertain) return 'uncertain';
  return null;
}

export function pointItem(view: LiveView, side: 1 | 2, clientKey: string): QueuedPoint | null {
  return view.current ? { clientKey, expectedSeq: view.lastSeq, gameNo: view.current.gameNo, action: 'POINT', side } : null;
}

export function setItem(view: LiveView, score1: number, score2: number, clientKey: string): QueuedPoint | null {
  return view.current ? { clientKey, expectedSeq: view.lastSeq, gameNo: view.current.gameNo, action: 'SET', score1, score2 } : null;
}

export function undoItem(view: LiveView, clientKey: string): QueuedPoint {
  return { clientKey, expectedSeq: view.lastSeq, gameNo: Math.max(1, view.current?.gameNo ?? view.games.length), action: 'UNDO' };
}

/** A tap not yet on its way is simply removed; anything else needs an UNDO row on the server. */
export function undoMode(queue: readonly QueuedPoint[], inFlight: number): 'remove-last' | 'send' {
  const last = queue[queue.length - 1];
  return last && queue.length > inFlight && last.action !== 'UNDO' ? 'remove-last' : 'send';
}

export interface StatusInput {
  queued: number;
  sending: boolean;
  offline: boolean;
}

export function statusText({ queued, sending, offline }: StatusInput): string {
  if (offline && queued > 0) return `Mất mạng: đã giữ ${queued} điểm trên máy`;
  if (offline) return 'Mất mạng';
  if (sending || queued > 0) return `Đang gửi ${queued} điểm`;
  return 'Đã lưu';
}

/** Left and right columns follow the swap; scores of a game follow them too. */
export const orient = <T>(swapped: boolean, side1: T, side2: T): [T, T] => (swapped ? [side2, side1] : [side1, side2]);

export const BLOCK_TEXT: Record<TapBlock, string> = {
  closed: 'Trận không còn nhận điểm.',
  decided: 'Trận đã đủ ván thắng.',
  'needs-set': 'Ván này đã đủ điểm nhưng chưa được lưu. Bấm "Sửa tỷ số ván" để lưu lại.',
  uncertain: 'Đang hoàn tác, chờ máy chủ…',
};

/** Why the score cannot be set by points, or null. A finished game is fine; a score that points could never finish is not. */
export function editScoreProblem(a: number | null, b: number | null, format: ScoreFormat, gameNo: number): string | null {
  if (a === null || b === null) return 'Nhập tỷ số cả hai bên';
  if (isPlayableScore({ score1: a, score2: b }, format, gameNo)) return null;
  const issue = checkGame({ score1: a, score2: b }, format, gameNo);
  return issue?.code === 'GAME_OVERRUN' || issue?.code === 'GAME_SCORE_INVALID' ? issue.message : `Ván ${gameNo}: tỷ số này không thể đạt được bằng từng điểm`;
}
