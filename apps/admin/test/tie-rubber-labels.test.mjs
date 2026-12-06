import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canEnterRubber,
  lineupsReady,
  nextRubberWithoutPlayers,
  rubberConfirmText,
  rubbersDecided,
  rubberOrderText,
  rubberPlayersText,
  RUBBER_STATE_LABELS,
  slotTitle,
  tieOrderLine,
} from '../src/pages/results/tie-rubber-labels.ts';

const rubber = (over) => ({ number: 1, kind: 'SINGLES', side1Slots: ['A'], side2Slots: ['X'], side1Players: [{ id: 'a1', name: 'An' }], side2Players: [{ id: 'b1', name: 'Xuân' }], state: 'SCHEDULED', resultType: null, winnerSide: null, games1: null, games2: null, games: [], ...over });
const tie = (over) => ({ format: 'FIVE_SINGLES', majority: 3, score1: 0, score2: 0, nextRubber: 1, lineup: { side1: {}, side2: {} }, lockedSlots: { side1: [], side2: [] }, rosters: { side1: [], side2: [] }, rubbers: [], ...over });

test('a rubber names its order by the slot letters, and the free doubles pair as "Đôi"', () => {
  assert.equal(rubberOrderText(rubber({})), 'A – X');
  assert.equal(rubberOrderText(rubber({ kind: 'DOUBLES', side1Slots: ['B', 'C'], side2Slots: ['Y', 'Z'] })), 'BC – YZ');
  assert.equal(rubberOrderText(rubber({ kind: 'DOUBLES', side1Slots: ['D1', 'D2'], side2Slots: ['D1', 'D2'] })), 'Đôi');
});

test('slot titles show the doubles slots as "Đôi 1" / "Đôi 2"', () => {
  assert.deepEqual(['A', 'X', 'D1', 'D2'].map(slotTitle), ['A', 'X', 'Đôi 1', 'Đôi 2']);
});

test('rubber states read as the match status words, and a rubber left unplayed as "Không thi đấu"', () => {
  assert.deepEqual(RUBBER_STATE_LABELS, { SCHEDULED: 'Chưa đấu', LIVE: 'Đang đấu', OFFICIAL: 'Đã chốt', NOT_PLAYED: 'Không thi đấu' });
});

test('players of a side are joined with " / ", or a dash before the line-up', () => {
  assert.equal(rubberPlayersText([{ id: 'p1', name: 'An' }, { id: 'p2', name: 'Bình' }]), 'An / Bình');
  assert.equal(rubberPlayersText([]), '—');
});

test('line-ups are ready once both sides fill every singles slot of the preset; the free pair is not required', () => {
  const full = { A: 'a', B: 'b', C: 'c' };
  assert.equal(lineupsReady(tie({ lineup: { side1: full, side2: { X: 'x', Y: 'y', Z: 'z' } } })), true);
  assert.equal(lineupsReady(tie({ lineup: { side1: full, side2: { X: 'x', Y: 'y' } } })), false);
  assert.equal(lineupsReady(tie({ format: 'FOUR_SINGLES_ONE_DOUBLES', lineup: { side1: { A: 'a', B: 'b' }, side2: { X: 'x', Y: 'y' } } })), true);
});

test('a rubber without players on both sides (a free pair not picked) is never offered, and the next one is named for the alert', () => {
  const pairless = rubber({ number: 3, kind: 'DOUBLES', side1Slots: ['D1', 'D2'], side2Slots: ['D1', 'D2'], side1Players: [] });
  assert.equal(canEnterRubber(pairless, tie({ nextRubber: 3 }), true), false);
  assert.equal(nextRubberWithoutPlayers(tie({ nextRubber: 3, rubbers: [rubber({}), pairless] })), 3);
  assert.equal(nextRubberWithoutPlayers(tie({ nextRubber: 1, rubbers: [rubber({})] })), null);
  assert.equal(nextRubberWithoutPlayers(tie({ nextRubber: null, rubbers: [pairless] })), null);
});

test('the rubbers decide the tie once a side reaches the majority', () => {
  assert.equal(rubbersDecided(tie({ score1: 3, score2: 0 })), true);
  assert.equal(rubbersDecided(tie({ score1: 2, score2: 2 })), false);
});

test('"Nhập" is offered on the next or a live rubber, and on an official rubber of an open tie only with the amend right', () => {
  const open = tie({ nextRubber: 2 });
  assert.equal(canEnterRubber(rubber({ number: 2 }), open, false), true);
  assert.equal(canEnterRubber(rubber({ number: 3, state: 'LIVE' }), open, false), true);
  assert.equal(canEnterRubber(rubber({ number: 3 }), open, false), false);
  assert.equal(canEnterRubber(rubber({ number: 1, state: 'OFFICIAL' }), open, false), false);
  assert.equal(canEnterRubber(rubber({ number: 1, state: 'OFFICIAL' }), open, true), true);
  assert.equal(canEnterRubber(rubber({ number: 5, state: 'NOT_PLAYED' }), tie({ nextRubber: null }), true), false);
});

test('the confirm message names the rubber, or the team match score once the tie is decided', () => {
  assert.equal(rubberConfirmText(2, { status: 'LIVE', tie: tie({ score1: 1, score2: 1 }) }), 'Đã chốt trận 2');
  assert.equal(rubberConfirmText(4, { status: 'OFFICIAL', tie: tie({ score1: 3, score2: 1 }) }), 'Đã chốt trận đồng đội 3–1');
});

test('the sheet order line lists the letters of each side with blanks, and the free pair when the format has one', () => {
  const five = [{ number: 1, label: 'A – X' }, { number: 2, label: 'B – Y' }, { number: 3, label: 'C – Z' }, { number: 4, label: 'A – Y' }, { number: 5, label: 'B – X' }];
  assert.equal(tieOrderLine(five), 'Thứ tự thi đấu: A ____ B ____ C ____ / X ____ Y ____ Z ____');
  const doublesFirst = [{ number: 1, label: 'BC – YZ' }, { number: 2, label: 'A – X' }];
  assert.equal(tieOrderLine(doublesFirst), 'Thứ tự thi đấu: A ____ B ____ C ____ / X ____ Y ____ Z ____');
  const free = [{ number: 1, label: 'A – X' }, { number: 2, label: 'Đôi' }, { number: 3, label: 'B – Y' }];
  assert.equal(tieOrderLine(free), 'Thứ tự thi đấu: A ____ B ____ Đôi ____ ____ / X ____ Y ____ Đôi ____ ____');
});

test('with the A-B-C side drawn by lot, a line-up is ready by the letters of each side', () => {
  const abc = { A: 'a', B: 'b', C: 'c' };
  const xyz = { X: 'x', Y: 'y', Z: 'z' };
  assert.equal(lineupsReady(tie({ abcSide: 2, lineup: { side1: xyz, side2: abc } })), true);
  assert.equal(lineupsReady(tie({ abcSide: 2, lineup: { side1: abc, side2: xyz } })), false);
  assert.equal(lineupsReady(tie({ abcSide: 1, lineup: { side1: abc, side2: xyz } })), true);
});
