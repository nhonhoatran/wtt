import { describe, expect, it } from 'vitest';
import type { PublicBracketMatch, PublicBracketRound } from '@kamito/shared';
import { pathToMatch, pickRound } from '../../src/lib/bracket-derivations';

function match(matchNo: number, extra: Partial<PublicBracketMatch> = {}): PublicBracketMatch {
  return {
    matchNo, orderInRound: 1, status: 'SCHEDULED', resultType: null, winnerSide: null, games1: null, games2: null,
    scheduledAt: null, table: null, side1: null, side2: null, side1Source: null, side2Source: null, games: [], ...extra,
  };
}

const semis: PublicBracketRound = { code: 'SF', number: 1, matches: [match(1), match(2)] };
const final: PublicBracketRound = { code: 'F', number: 2, matches: [match(3, { side1Source: { type: 'WINNER_OF', matchNo: 1 }, side2Source: { type: 'WINNER_OF', matchNo: 2 } })] };
const third: PublicBracketRound = { code: '3P', number: 3, matches: [match(4, { side1Source: { type: 'LOSER_OF', matchNo: 1 }, side2Source: { type: 'LOSER_OF', matchNo: 2 } })] };

describe('pickRound with a third-place round', () => {
  it('accepts the third-place round the section carries and keeps the default round', () => {
    expect(pickRound(3, [semis, final], third)).toBe(3);
    expect(pickRound(null, [semis, final], third)).toBe(1);
  });

  it('ignores the third-place number when the section has none', () => {
    expect(pickRound(3, [semis, final])).toBe(1);
    expect(pickRound(3, [semis, final], null)).toBe(1);
  });
});

describe('pathToMatch on the third-place match', () => {
  it('shows the loser source of each side while the semifinals are open', () => {
    const [left, right] = pathToMatch([semis, final, third], 4);
    expect(left).toEqual([{ kind: 'source', source: { type: 'LOSER_OF', matchNo: 1 } }]);
    expect(right).toEqual([{ kind: 'source', source: { type: 'LOSER_OF', matchNo: 2 } }]);
  });
});
