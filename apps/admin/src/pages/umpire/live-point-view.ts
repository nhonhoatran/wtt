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
  const applied = new Set(state.recentKeys ?? []);
  for (const item of queue) {
    // The server already holds this tap (its answer was lost, or the page was reloaded): counting it again would double it.
    if (applied.has(item.clientKey)) continue;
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

export type TapBlock = 'closed' | 'decided' | 'finished' | 'needs-set' | 'uncertain' | 'stopped' | 'queue-full';

/** Why a tap would be refused, or null when the buttons may work. `extra` is what only the hook knows. */
export function tapBlock(state: AdminLiveState, view: LiveView, extra: 'stopped' | 'queue-full' | null = null): TapBlock | null {
  if (extra === 'stopped') return 'stopped';
  if (!state.canEnter || state.status === 'OFFICIAL') return 'closed';
  if (view.decided) return 'decided';
  // Only when the server refuses taps after "Kết thúc trận" (setting on); with it off the phone keeps scoring as before.
  if (state.lockedAfterFinish && state.finishedAt) return 'finished';
  if (view.needsSet) return 'needs-set';
  if (view.uncertain) return 'uncertain';
  return extra;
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

/**
 * A tap that was never put on the wire is simply removed. One that was ever sent (in flight, timed out, or restored after a reload)
 * may already be on the server, so it needs an UNDO row: the server takes the queue in order, so the UNDO hits that tap either way.
 */
export function undoMode(queue: readonly QueuedPoint[], sentKeys: ReadonlySet<string>): 'remove-last' | 'send' {
  const last = queue[queue.length - 1];
  return last && last.action !== 'UNDO' && !sentKeys.has(last.clientKey) ? 'remove-last' : 'send';
}

/**
 * "Hoàn tác" while taps are held (match finished): drops the newest tap that still counts, with any tap/undo pairs after it.
 * Null when nothing held can be taken back on the phone (only UNDO rows for taps the server holds).
 */
export function undoHeld(queue: readonly QueuedPoint[]): QueuedPoint[] | null {
  const last = countedIndexes(queue).pop();
  return last === undefined ? null : queue.slice(0, last);
}

/** Indexes of the taps that still count: a queued UNDO cancels the tap before it. */
const countedIndexes = (queue: readonly QueuedPoint[]): number[] => {
  const counted: number[] = [];
  queue.forEach((item, index) => (item.action === 'UNDO' ? counted.pop() : counted.push(index)));
  return counted;
};

/** The N of "Còn N điểm chưa gửi": point taps that still count (any other counted rows when there are none). 0 means nothing real is held: only undos of taps the server has, which it accepts while finished. */
export function heldCount(queue: readonly QueuedPoint[]): number {
  const counted = countedIndexes(queue);
  return counted.filter((index) => queue[index]!.action === 'POINT').length || counted.length;
}

/** Queued items the server already lists in `recentKeys` are done; the rest stay. */
export function pruneApplied(queue: readonly QueuedPoint[], state: Pick<AdminLiveState, 'recentKeys'>): QueuedPoint[] {
  const applied = new Set(state.recentKeys ?? []);
  return queue.some((item) => applied.has(item.clientKey)) ? queue.filter((item) => !applied.has(item.clientKey)) : (queue as QueuedPoint[]);
}

export interface StatusInput {
  /** Queued point taps (UNDO and SET rows are not points). */
  points: number;
  /** Everything waiting to be sent. */
  pending: number;
  sending: boolean;
  /** The last send never reached the server. */
  offline: boolean;
  /** The server answered with an error and the send is being retried. */
  serverError: boolean;
  /** Taps wait on the phone because the match is finished. */
  held?: boolean;
}

export function statusText({ points, pending, sending, offline, serverError, held }: StatusInput): string {
  if (held && pending > 0) return points > 0 ? `Đang giữ ${points} điểm trên máy, chưa gửi` : 'Đang giữ thao tác trên máy, chưa gửi';
  if (offline && pending > 0) return points > 0 ? `Mất mạng: đã giữ ${points} điểm trên máy` : 'Mất mạng: thao tác được giữ trên máy';
  if (serverError && pending > 0) return 'Máy chủ lỗi, đang thử lại';
  if (sending || pending > 0) return points > 0 ? `Đang gửi ${points} điểm` : 'Đang gửi';
  return 'Đã lưu';
}

/** Left and right columns follow the swap; scores of a game follow them too. */
export const orient = <T>(swapped: boolean, side1: T, side2: T): [T, T] => (swapped ? [side2, side1] : [side1, side2]);

export const BLOCK_TEXT: Record<TapBlock, string> = {
  closed: 'Trận không còn nhận điểm.',
  decided: 'Trận đã đủ ván thắng.',
  finished: 'Trận đã được báo kết thúc. Bấm "Hủy kết thúc" nếu còn đấu tiếp.',
  'needs-set': 'Ván này đã đủ điểm nhưng chưa được lưu. Bấm "Sửa tỷ số ván" để lưu lại.',
  uncertain: 'Đang hoàn tác, chờ máy chủ…',
  stopped: 'Không bấm điểm được cho trận này nữa. Nhờ BĐH kiểm tra phân công.',
  'queue-full': 'Hàng đợi trên máy đã đầy. Chờ có mạng để gửi bớt rồi bấm tiếp.',
};

export const heldText = (count: number): string => `Trận đã được báo kết thúc. Còn ${count} điểm chưa gửi.`;

/** Why the score cannot be set by points, or null. A finished game is fine; a score that points could never finish is not. */
export function editScoreProblem(a: number | null, b: number | null, format: ScoreFormat, gameNo: number): string | null {
  if (a === null || b === null) return 'Nhập tỷ số cả hai bên';
  if (isPlayableScore({ score1: a, score2: b }, format, gameNo)) return null;
  const issue = checkGame({ score1: a, score2: b }, format, gameNo);
  return issue?.code === 'GAME_OVERRUN' || issue?.code === 'GAME_SCORE_INVALID' ? issue.message : `Ván ${gameNo}: tỷ số này không thể đạt được bằng từng điểm`;
}
