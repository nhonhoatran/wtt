import { describe, expect, it } from 'vitest';
import { foldView } from './view';
import { point, state } from './test-support';

describe('optimistic native point view', () => {
  it('carries a legal game ending into the next game using competition-engine', () => {
    const base = state({ current: { gameNo: 1, score1: 10, score2: 4 } });
    const first = point();
    const second = { ...point(1, 2), gameNo: 2 };
    expect(foldView(base, [first, second])).toMatchObject({ games: [{ score1: 11, score2: 4 }],
      current: { gameNo: 2, score1: 0, score2: 1 }, gamesWon: [1, 0], lastSeq: 2 });
  });
  it('does not count an acknowledged key twice', () => {
    const item = point();
    const base = state({ recentKeys: [item.clientKey], lastSeq: 1, current: { gameNo: 1, score1: 1, score2: 0 } });
    expect(foldView(base, [item]).current?.score1).toBe(1);
  });
  it('local undo rolls back the current optimistic tap, server-only undo waits for ACK', () => {
    const first = point();
    const undo = { ...point(1), action: 'UNDO' as const };
    expect(foldView(state(), [first, undo])).toMatchObject({ current: { score1: 0, score2: 0 }, uncertain: false });
    expect(foldView(state({ lastSeq: 1 }), [undo]).uncertain).toBe(true);
  });
  it('does not rebase a queue when the server sequence moved', () => {
    expect(foldView(state({ lastSeq: 4 }), [point()])).toMatchObject({ uncertain: true, current: { score1: 0 } });
  });
});
