import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLOCK_TEXT, editScoreProblem, foldView, orient, pointItem, setItem, statusText, tapBlock, undoItem, undoMode } from '../src/pages/umpire/live-point-view.ts';

const format = { bestOf: 3, pointsPerGame: 11, winBy: 2 };
const server = (over = {}) => ({ mode: 'POINT', status: 'LIVE', version: 3, format, games: [], current: { gameNo: 1, score1: 0, score2: 0 }, lastSeq: 0, decided: false, canEnter: true, ...over });
const tap = (seq, side, gameNo = 1) => ({ clientKey: `k${seq}-${side}-${gameNo}`, expectedSeq: seq, gameNo, action: 'POINT', side });
const run = (state, sides) => sides.reduce((q, side) => [...q, tap(state.lastSeq + q.length, side)], []);

test('queued taps are applied on top of the server score', () => {
  const view = foldView(server({ current: { gameNo: 1, score1: 4, score2: 2 }, lastSeq: 6 }), [tap(6, 1), tap(7, 2), tap(8, 1)]);
  assert.deepEqual(view.current, { gameNo: 1, score1: 6, score2: 3 });
  assert.equal(view.lastSeq, 9);
  assert.equal(view.decided, false);
});

test('the game that ends moves to the next game and keeps counting seq', () => {
  const state = server({ current: { gameNo: 1, score1: 10, score2: 3 }, lastSeq: 13 });
  const view = foldView(state, [tap(13, 1), tap(14, 2)]);
  assert.deepEqual(view.games, [{ score1: 11, score2: 3 }]);
  assert.deepEqual(view.current, { gameNo: 2, score1: 0, score2: 1 });
  assert.equal(view.lastSeq, 15);
  assert.deepEqual(view.gamesWon, [1, 0]);
  assert.equal(pointItem(view, 2, 'x').gameNo, 2);
  assert.equal(pointItem(view, 2, 'x').expectedSeq, 15);
});

test('the deciding game closes the match and no further tap is offered', () => {
  const state = server({ games: [{ number: 1, score1: 11, score2: 5 }], current: { gameNo: 2, score1: 10, score2: 8 }, lastSeq: 30 });
  const view = foldView(state, [tap(30, 1)]);
  assert.equal(view.decided, true);
  assert.equal(view.current, null);
  assert.equal(pointItem(view, 1, 'x'), null);
  assert.equal(tapBlock(state, view), 'decided');
  assert.equal(BLOCK_TEXT.decided.length > 0, true);
});

test('a SET replaces the game score and a finishing SET ends the game', () => {
  const state = server({ lastSeq: 2 });
  assert.deepEqual(foldView(state, [{ ...setItem(foldView(state, []), 7, 5, 's1') }]).current, { gameNo: 1, score1: 7, score2: 5 });
  const done = foldView(state, [setItem(foldView(state, []), 11, 4, 's2')]);
  assert.deepEqual(done.games, [{ score1: 11, score2: 4 }]);
  assert.equal(done.current.gameNo, 2);
});

test('UNDO of a queued tap restores the earlier view, across a game end too', () => {
  const state = server({ current: { gameNo: 1, score1: 10, score2: 3 }, lastSeq: 13 });
  const queue = [tap(13, 1), { clientKey: 'u', expectedSeq: 14, gameNo: 2, action: 'UNDO' }];
  const view = foldView(state, queue);
  assert.deepEqual(view.games, []);
  assert.deepEqual(view.current, { gameNo: 1, score1: 10, score2: 3 });
  assert.equal(view.lastSeq, 15);
  assert.equal(view.uncertain, false);
});

test('UNDO of a point only the server holds is uncertain and blocks taps until it lands', () => {
  const state = server({ current: { gameNo: 1, score1: 4, score2: 2 }, lastSeq: 6 });
  const view = foldView(state, [undoItem(foldView(state, []), 'u')]);
  assert.equal(view.uncertain, true);
  assert.deepEqual(view.current, { gameNo: 1, score1: 4, score2: 2 });
  assert.equal(tapBlock(state, view), 'uncertain');
});

test('a game that is over on the server but not saved needs a SET and refuses taps', () => {
  const state = server({ current: { gameNo: 1, score1: 11, score2: 4 }, lastSeq: 20 });
  const view = foldView(state, []);
  assert.equal(view.needsSet, true);
  assert.equal(tapBlock(state, view), 'needs-set');
  assert.equal(foldView(state, [tap(20, 1)]).lastSeq, 20);
  const fixed = foldView(state, [setItem(view, 9, 7, 's')]);
  assert.equal(fixed.needsSet, false);
  assert.deepEqual(fixed.current, { gameNo: 1, score1: 9, score2: 7 });
});

test('closed matches refuse taps', () => {
  const state = server({ canEnter: false });
  assert.equal(tapBlock(state, foldView(state, [])), 'closed');
  const official = server({ status: 'OFFICIAL', current: null });
  assert.equal(tapBlock(official, foldView(official, [])), 'closed');
  assert.equal(tapBlock(server(), foldView(server(), [])), null);
});

test('a long run of taps folds to the expected score', () => {
  const state = server();
  const view = foldView(state, run(state, [1, 1, 2, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1]));
  assert.deepEqual(view.games, [{ score1: 11, score2: 4 }]);
  assert.deepEqual(view.current, { gameNo: 2, score1: 0, score2: 0 });
});

test('undo removes a tap that is not on its way, else sends an UNDO', () => {
  assert.equal(undoMode([], 0), 'send');
  assert.equal(undoMode([tap(1, 1)], 1), 'send');
  assert.equal(undoMode([tap(1, 1), tap(2, 1)], 1), 'remove-last');
  assert.equal(undoMode([tap(1, 1), { ...tap(2, 1), action: 'UNDO' }], 0), 'send');
});

test('status text and side orientation', () => {
  assert.equal(statusText({ queued: 0, sending: false, offline: false }), 'Đã lưu');
  assert.equal(statusText({ queued: 2, sending: true, offline: false }), 'Đang gửi 2 điểm');
  assert.equal(statusText({ queued: 3, sending: false, offline: true }), 'Mất mạng: đã giữ 3 điểm trên máy');
  assert.equal(statusText({ queued: 0, sending: false, offline: true }), 'Đã lưu');
  assert.deepEqual(orient(true, 'a', 'b'), ['b', 'a']);
  assert.deepEqual(orient(false, 'a', 'b'), ['a', 'b']);
});

test('the edit-game modal accepts playable scores and refuses ones points could not reach', () => {
  assert.equal(editScoreProblem(7, 5, format, 1), null);
  assert.equal(editScoreProblem(11, 4, format, 1), null);
  assert.match(editScoreProblem(null, 3, format, 1), /cả hai bên/);
  assert.match(editScoreProblem(15, 2, format, 1), /vượt quá/);
  assert.match(editScoreProblem(11, 11, { ...format, winBy: 1 }, 2), /không thể đạt được/);
});
