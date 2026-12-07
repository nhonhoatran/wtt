import { describe, expect, it } from 'vitest';
import { applyItem, currentGameOf, decided, finishedGames, isPlayableScore, liveGameState, type PointLogEntry } from './live-point-state.js';

const F = { bestOf: 5, pointsPerGame: 11, winBy: 2 };
const points = (gameNo: number, sides: number[], from = 1): PointLogEntry[] => sides.map((side, i) => ({ seq: from + i, gameNo, kind: 'POINT', side }));
const run = (a: number, b: number, gameNo = 1) => points(gameNo, [...Array(a).fill(1), ...Array(b).fill(2)]);

describe('liveGameState', () => {
  it('11-9 ends the game', () => {
    expect(liveGameState(run(11, 9), 1, F)).toMatchObject({ score1: 11, score2: 9, gameOver: true, winner: 1, lastSeq: 20 });
  });
  it('11-10 does not end it; 10-10 then 12-10 does', () => {
    expect(liveGameState(run(11, 10), 1, F).gameOver).toBe(false);
    const tens = [...run(10, 10), ...points(1, [1, 1], 21)];
    expect(liveGameState(tens, 1, F)).toMatchObject({ score1: 12, score2: 10, gameOver: true });
  });
  it('a SET is the baseline and later points add to it', () => {
    const log: PointLogEntry[] = [...points(1, [2, 2]), { seq: 3, gameNo: 1, kind: 'SET', score1: 7, score2: 4 }, ...points(1, [1, 2], 4)];
    expect(liveGameState(log, 1, F)).toMatchObject({ score1: 8, score2: 5, gameOver: false, lastSeq: 5 });
  });
  it('undone rows and UNDO markers are ignored but still advance lastSeq', () => {
    const log: PointLogEntry[] = [
      { seq: 1, gameNo: 1, kind: 'POINT', side: 1 },
      { seq: 2, gameNo: 1, kind: 'POINT', side: 1, undone: true },
      { seq: 3, gameNo: 1, kind: 'UNDO' },
    ];
    expect(liveGameState(log, 1, F)).toMatchObject({ score1: 1, score2: 0, lastSeq: 3 });
  });
  it('an undone SET falls back to the previous baseline', () => {
    const log: PointLogEntry[] = [{ seq: 1, gameNo: 1, kind: 'SET', score1: 3, score2: 3 }, { seq: 2, gameNo: 1, kind: 'SET', score1: 9, score2: 2, undone: true }, ...points(1, [2], 3)];
    expect(liveGameState(log, 1, F)).toMatchObject({ score1: 3, score2: 4 });
  });
  it('rows of another game do not count', () => {
    expect(liveGameState([...run(11, 0, 1), ...points(2, [2], 12)], 2, F)).toMatchObject({ gameNo: 2, score1: 0, score2: 1, lastSeq: 12 });
  });
  it('an empty log is 0-0', () => {
    expect(liveGameState([], 1, F)).toEqual({ gameNo: 1, score1: 0, score2: 0, lastSeq: 0, gameOver: false, winner: null });
  });
});

describe('applyItem', () => {
  it('agrees with the reducer point by point', () => {
    let state = liveGameState([], 1, F);
    const log: PointLogEntry[] = [];
    for (const side of [1, 2, 1, 1, 2, 2, 1]) {
      state = applyItem(state, { action: 'POINT', side }, F);
      log.push({ seq: log.length + 1, gameNo: 1, kind: 'POINT', side });
      expect(state).toEqual(liveGameState(log, 1, F));
    }
  });
  it('a finished game takes no more points; a SET replaces the score', () => {
    const over = liveGameState(run(11, 3), 1, F);
    expect(applyItem(over, { action: 'POINT', side: 2 }, F)).toBe(over);
    expect(applyItem(over, { action: 'SET', score1: 4, score2: 4 }, F)).toMatchObject({ score1: 4, score2: 4, gameOver: false });
  });
});

describe('saved games helpers', () => {
  const g = (score1: number, score2: number) => ({ score1, score2 });
  it('finishedGames stops at the game in play', () => {
    expect(finishedGames([g(11, 5), g(7, 3)], F)).toEqual([g(11, 5)]);
  });
  it('best-of-5 is decided after 3 games won, not after 2', () => {
    expect(decided([g(11, 5), g(11, 5)], F).decided).toBe(false);
    expect(decided([g(11, 5), g(3, 11), g(11, 0), g(11, 4)], F)).toEqual({ decided: true, winner: 1 });
    expect(decided([g(0, 11), g(0, 11), g(0, 11)], F).winner).toBe(2);
  });
  it('currentGameOf: next game number with the desk partial score, null when decided', () => {
    expect(currentGameOf([], F)).toEqual({ gameNo: 1, score1: 0, score2: 0 });
    expect(currentGameOf([g(11, 5), g(6, 8)], F)).toEqual({ gameNo: 2, score1: 6, score2: 8 });
    expect(currentGameOf([g(11, 5), g(11, 5), g(11, 5)], F)).toBeNull();
  });
});

describe('isPlayableScore', () => {
  const g = (score1: number, score2: number) => ({ score1, score2 });
  it('accepts scores points can reach, finished games, and win-by-2 deuce', () => {
    expect(isPlayableScore(g(6, 8), F, 1)).toBe(true);
    expect(isPlayableScore(g(11, 3), F, 1)).toBe(true);
    expect(isPlayableScore(g(10, 10), F, 1)).toBe(true);
    expect(isPlayableScore(g(13, 12), F, 1)).toBe(true);
  });
  it('refuses overruns and, with win-by-1, scores where one more point would overrun', () => {
    const one = { bestOf: 5, pointsPerGame: 11, winBy: 1 };
    expect(isPlayableScore(g(15, 3), F, 1)).toBe(false);
    expect(isPlayableScore(g(11, 11), one, 1)).toBe(false);
    expect(isPlayableScore(g(12, 12), one, 1)).toBe(false);
    expect(isPlayableScore(g(10, 10), one, 1)).toBe(true);
  });
});
