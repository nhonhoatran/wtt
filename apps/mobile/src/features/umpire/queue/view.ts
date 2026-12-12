import { applyItem, checkGame, decided, type GameScore, type LiveGameState } from '@kamito/competition-engine';
import type { AdminLiveState } from '@kamito/shared';
import type { QueuedPoint, QueueView } from './types';

/** Only orchestration lives here; game endings and score rules use the server's reducer. */
export function foldView(state: AdminLiveState, queue: readonly QueuedPoint[]): QueueView {
  let games: GameScore[] = state.games.map(({ score1, score2 }) => ({ score1, score2 }));
  let current: LiveGameState | null = state.current ? {
    ...state.current, lastSeq: state.lastSeq,
    gameOver: checkGame(state.current, state.format, state.current.gameNo) === null, winner: null,
  } : null;
  let lastSeq = state.lastSeq;
  let uncertain = false;
  const history: { games: GameScore[]; current: LiveGameState | null }[] = [];
  const applied = new Set(state.recentKeys);
  for (const item of queue) {
    if (applied.has(item.clientKey)) continue;
    if (item.expectedSeq !== lastSeq) { uncertain = true; break; }
    if (item.action === 'UNDO') {
      lastSeq++;
      const before = history.pop();
      if (before) ({ games, current } = before);
      else { uncertain = true; break; }
      continue;
    }
    if (!current || (current.gameOver && item.action === 'POINT') || item.gameNo !== current.gameNo) {
      uncertain = true;
      break;
    }
    history.push({ games, current });
    const next = applyItem({ ...current, lastSeq }, { ...item, action: item.action }, state.format);
    lastSeq = next.lastSeq;
    if (!next.gameOver) { current = next; continue; }
    games = [...games, { score1: next.score1, score2: next.score2 }];
    current = decided(games, state.format).decided ? null : {
      gameNo: next.gameNo + 1, score1: 0, score2: 0, lastSeq, gameOver: false, winner: null,
    };
  }
  return {
    games,
    current: current ? { gameNo: current.gameNo, score1: current.score1, score2: current.score2 } : null,
    lastSeq,
    decided: decided(games, state.format).decided,
    uncertain,
    needsSet: current?.gameOver === true,
    gamesWon: [games.filter((g) => g.score1 > g.score2).length, games.filter((g) => g.score2 > g.score1).length],
  };
}
