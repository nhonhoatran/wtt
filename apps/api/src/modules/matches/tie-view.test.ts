import { TEAM_TIE_FORMATS } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { toTieView, type TieViewInput, type TieViewRubberRow } from './tie-view.js';

const preset = TEAM_TIE_FORMATS.FIVE_SINGLES;
const lineup = [
  ...['A', 'B', 'C'].map((slot, i) => ({ side: 1 as const, slot, playerId: `p${i}`, name: `Player ${i}` })),
  ...['X', 'Y', 'Z'].map((slot, i) => ({ side: 2 as const, slot, playerId: `q${i}`, name: `Opponent ${i}` })),
];
const rubber = (number: number, status: TieViewRubberRow['status'], winnerSide: 1 | 2 | null = null): TieViewRubberRow => ({
  number,
  status,
  resultType: status === 'OFFICIAL' ? 'NORMAL' : null,
  winnerSide,
  games1: status === 'OFFICIAL' ? (winnerSide === 1 ? 3 : 0) : null,
  games2: status === 'OFFICIAL' ? (winnerSide === 2 ? 3 : 0) : null,
  games: status === 'SCHEDULED' ? [] : [{ score1: 11, score2: 7 }],
});
const view = (rubbers: TieViewRubberRow[], tieOfficial = false) =>
  toTieView({ preset, tieOfficial, rubbers, lineup, rosters: { side1: [], side2: [] } } satisfies TieViewInput);

describe('toTieView', () => {
  it('locks the slots used by started rubbers only', () => {
    const tie = view([rubber(1, 'OFFICIAL', 1), rubber(2, 'LIVE'), rubber(3, 'SCHEDULED')]);
    expect(tie.lockedSlots).toEqual({ side1: ['A', 'B'], side2: ['X', 'Y'] });
    expect(tie.lineup).toEqual({ side1: { A: 'p0', B: 'p1', C: 'p2' }, side2: { X: 'q0', Y: 'q1', Z: 'q2' } });
  });

  it('marks the rubbers left after a decision NOT_PLAYED, with no next rubber', () => {
    const tie = view([1, 2, 3].map((n) => rubber(n, 'OFFICIAL', 1)));
    expect([tie.score1, tie.score2, tie.majority, tie.nextRubber]).toEqual([3, 0, 3, null]);
    expect(tie.rubbers.map((r) => r.state)).toEqual(['OFFICIAL', 'OFFICIAL', 'OFFICIAL', 'NOT_PLAYED', 'NOT_PLAYED']);
  });

  it('points at the first rubber not official; a missing row is SCHEDULED with its players named', () => {
    const tie = view([rubber(1, 'OFFICIAL', 2)]);
    expect(tie.nextRubber).toBe(2);
    expect(tie.rubbers[1]).toMatchObject({ number: 2, kind: 'SINGLES', state: 'SCHEDULED', side1Slots: ['B'], side2Slots: ['Y'], games: [] });
    expect(tie.rubbers[1]!.side1Players).toEqual([{ id: 'p1', name: 'Player 1' }]);
    expect(tie.rubbers[0]).toMatchObject({ winnerSide: 2, games1: 0, games2: 3, games: [{ score1: 11, score2: 7 }] });
  });

  it('closes every rubber of a tie decided without play', () => {
    const tie = view([], true);
    expect(tie.rubbers.map((r) => r.state)).toEqual(Array(5).fill('NOT_PLAYED'));
    expect(tie.nextRubber).toBeNull();
  });
});

describe('toTieView with the A-B-C side drawn (abcSide 2)', () => {
  // Side 1 holds X/Y/Z, side 2 holds A/B/C.
  const swapped = [
    ...['X', 'Y', 'Z'].map((slot, i) => ({ side: 1 as const, slot, playerId: `p${i}`, name: `Player ${i}` })),
    ...['A', 'B', 'C'].map((slot, i) => ({ side: 2 as const, slot, playerId: `q${i}`, name: `Opponent ${i}` })),
  ];
  const lotView = (rubbers: TieViewRubberRow[], abcSide: number | null = 2) =>
    toTieView({ preset, tieOfficial: false, rubbers, lineup: swapped, rosters: { side1: [], side2: [] }, sideByLot: true, abcSide });

  it('labels each rubber per match side and resolves players through the swapped slots', () => {
    const tie = lotView([]);
    expect(tie).toMatchObject({ abcSide: 2, sideByLot: true, sidesLocked: true, sidesPending: false });
    expect(tie.rubbers[0]).toMatchObject({ side1Slots: ['X'], side2Slots: ['A'] });
    expect(tie.rubbers[0]!.side1Players).toEqual([{ id: 'p0', name: 'Player 0' }]);
    expect(tie.rubbers[0]!.side2Players).toEqual([{ id: 'q0', name: 'Opponent 0' }]);
    expect(tie.rubbers[3]).toMatchObject({ side1Slots: ['Y'], side2Slots: ['A'] });
  });

  it('locks the slots of the side that plays A-B-C by its own letters', () => {
    const tie = lotView([rubber(1, 'OFFICIAL', 2), rubber(2, 'LIVE')]);
    expect(tie.lockedSlots).toEqual({ side1: ['X', 'Y'], side2: ['A', 'B'] });
  });

  it('is pending until a lot is recorded, then reads as side 1', () => {
    const tie = lotView([], null);
    expect(tie).toMatchObject({ abcSide: 1, sidesPending: true, sidesLocked: true });
  });

  it('keeps the old output when the switch is off', () => {
    expect(view([])).toMatchObject({ abcSide: 1, sideByLot: false, sidesPending: false });
  });
});
