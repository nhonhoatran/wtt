import { describe, expect, it } from 'vitest';
import { finishedAtChange } from './match-play-end.js';

const g = (score1: number, score2: number) => ({ score1, score2 });
const format = { bestOf: 3, pointsPerGame: 11, winBy: 2 };
const now = new Date('2026-12-07T08:00:00.000Z');
const earlier = new Date('2026-12-07T07:50:00.000Z');

describe('finishedAtChange', () => {
  it('stamps the deciding game once', () => {
    expect(finishedAtChange(null, [g(11, 5)], [g(11, 5), g(11, 7)], format, now)).toEqual({ finishedAt: now });
    expect(finishedAtChange(earlier, [g(11, 5)], [g(11, 5), g(11, 7)], format, now)).toEqual({});
  });
  it('does not count a game still in play', () => {
    expect(finishedAtChange(null, [g(11, 5)], [g(11, 5), g(9, 4)], format, now)).toEqual({});
  });
  it('clears it when the decision is taken back', () => {
    expect(finishedAtChange(now, [g(11, 5), g(11, 7)], [g(11, 5)], format, now)).toEqual({ finishedAt: null });
  });
  it('keeps a manual finish of an undecided match', () => {
    expect(finishedAtChange(now, [g(11, 5), g(5, 11)], [g(11, 5), g(5, 11), g(2, 3)], format, now)).toEqual({});
  });
});
