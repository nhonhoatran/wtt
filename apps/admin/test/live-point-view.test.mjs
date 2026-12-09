import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLOCK_TEXT, editScoreProblem, foldView, orient, pointItem, pruneApplied, setItem, statusText, tapBlock, undoHeld, undoItem, undoMode, heldText, heldCount } from '../src/pages/umpire/live-point-view.ts';

const format = { bestOf: 3, pointsPerGame: 11, winBy: 2 };
const server = (over = {}) => ({ mode: 'POINT', status: 'LIVE', version: 3, format, games: [], current: { gameNo: 1, score1: 0, score2: 0 }, lastSeq: 0, decided: false, recentKeys: [], canEnter: true, ...over });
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

test('undo removes a tap never sent, but sends an UNDO for one that was ever on the wire (timeout then undo)', () => {
  assert.equal(undoMode([], new Set()), 'send');
  assert.equal(undoMode([tap(1, 1)], new Set()), 'remove-last');
  // The batch timed out after the server committed it: the key is known to have been sent, so removing it locally would bring it back.
  assert.equal(undoMode([tap(1, 1)], new Set([tap(1, 1).clientKey])), 'send');
  assert.equal(undoMode([tap(1, 1), tap(2, 1)], new Set([tap(1, 1).clientKey])), 'remove-last');
  assert.equal(undoMode([tap(1, 1), { ...tap(2, 1), action: 'UNDO' }], new Set()), 'send');
});

test('timeout then undo folds to the score without the tap and keeps the seq in step with the server', () => {
  const state = server();
  const queue = [tap(0, 1), { clientKey: 'u', expectedSeq: 1, gameNo: 1, action: 'UNDO' }];
  const view = foldView(state, queue);
  assert.deepEqual(view.current, { gameNo: 1, score1: 0, score2: 0 });
  assert.equal(view.lastSeq, 2);
  // The server applied the tap before the answer was lost, then took the UNDO: its seq is 2 too.
  const after = foldView(server({ lastSeq: 2, recentKeys: [tap(0, 1).clientKey, 'u'] }), queue);
  assert.deepEqual(after.current, { gameNo: 1, score1: 0, score2: 0 });
  assert.equal(after.lastSeq, 2);
});

test('reload with taps the server already saved: they are not counted twice and the next tap uses the right seq', () => {
  const saved = tap(0, 1);
  const state = server({ current: { gameNo: 1, score1: 1, score2: 0 }, lastSeq: 1, recentKeys: [saved.clientKey] });
  const view = foldView(state, [saved]);
  assert.deepEqual(view.current, { gameNo: 1, score1: 1, score2: 0 });
  assert.equal(view.lastSeq, 1);
  assert.equal(pointItem(view, 2, 'n').expectedSeq, 1);
  assert.deepEqual(pruneApplied([saved, tap(1, 2)], state), [tap(1, 2)]);
  assert.equal(pruneApplied([tap(1, 2)], state).length, 1);
});

test('reload with taps the server never got: they are applied once on top of the server score', () => {
  const state = server({ current: { gameNo: 1, score1: 1, score2: 0 }, lastSeq: 1, recentKeys: ['other'] });
  const unsaved = tap(1, 1);
  const view = foldView(state, [unsaved]);
  assert.deepEqual(view.current, { gameNo: 1, score1: 2, score2: 0 });
  assert.equal(view.lastSeq, 2);
  // An undo of a restored tap is an UNDO row, whether or not the earlier attempt landed.
  assert.equal(undoMode([unsaved], new Set([unsaved.clientKey])), 'send');
  assert.equal(foldView(state, [unsaved, { clientKey: 'u', expectedSeq: 2, gameNo: 1, action: 'UNDO' }]).current.score1, 1);
});

test('a stopped page and a full queue refuse taps with their own block', () => {
  const state = server();
  const view = foldView(state, []);
  assert.equal(tapBlock(state, view, 'stopped'), 'stopped');
  assert.equal(tapBlock(state, view, 'queue-full'), 'queue-full');
  assert.equal(tapBlock(server({ canEnter: false }), view, 'queue-full'), 'closed');
  assert.ok(BLOCK_TEXT.stopped && BLOCK_TEXT['queue-full']);
});

test('status text counts point taps only and tells a network loss from a server error', () => {
  const s = (over) => statusText({ points: 0, pending: 0, sending: false, offline: false, serverError: false, ...over });
  assert.equal(s({}), 'Đã lưu');
  assert.equal(s({ points: 2, pending: 3, sending: true }), 'Đang gửi 2 điểm');
  assert.equal(s({ points: 0, pending: 1, sending: true }), 'Đang gửi');
  assert.equal(s({ points: 3, pending: 3, offline: true }), 'Mất mạng: đã giữ 3 điểm trên máy');
  assert.equal(s({ points: 3, pending: 3, serverError: true }), 'Máy chủ lỗi, đang thử lại');
  assert.equal(s({ offline: true }), 'Đã lưu');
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

test('a finished match blocks taps only when the server says it refuses them; undo and decided keep their meaning', () => {
  const finishedAt = '2026-12-08T10:00:00.000Z';
  const plain = server({ finishedAt });
  assert.equal(tapBlock(plain, foldView(plain, [])), null);
  const locked = server({ finishedAt, lockedAfterFinish: true });
  assert.equal(tapBlock(locked, foldView(locked, [])), 'finished');
  assert.equal(tapBlock(server({ lockedAfterFinish: true, finishedAt: null }), foldView(server(), [])), null);
  assert.match(BLOCK_TEXT.finished, /Hủy kết thúc/);
  const decidedState = server({ finishedAt, lockedAfterFinish: true, games: [{ number: 1, score1: 11, score2: 0 }, { number: 2, score1: 11, score2: 0 }], current: null, decided: true });
  assert.equal(tapBlock(decidedState, foldView(decidedState, [])), 'decided');
});

test('undo on held taps removes the newest tap that still counts, with the pairs after it', () => {
  const undone = (n) => ({ ...tap(n, 1), action: 'UNDO' });
  assert.deepEqual(undoHeld([tap(1, 1), tap(2, 2)]).map((i) => i.clientKey), [tap(1, 1).clientKey]);
  assert.deepEqual(undoHeld([tap(1, 1)]), []);
  // [tap, tap, UNDO]: the second tap is already cancelled, so the first one is what the umpire takes back.
  assert.deepEqual(undoHeld([tap(1, 1), tap(2, 2), undone(3)]), []);
  assert.deepEqual(undoHeld([tap(1, 1), tap(2, 2), tap(3, 1), undone(4)]).map((i) => i.clientKey), [tap(1, 1).clientKey]);
  // Only an UNDO of a tap the server holds: nothing to remove on the phone.
  assert.equal(undoHeld([undone(1)]), null);
  assert.equal(undoHeld([]), null);
});

test('the held message names how many points are still on the phone', () => {
  assert.equal(heldText(3), 'Trận đã được báo kết thúc. Còn 3 điểm chưa gửi.');
});

test('while taps are held the status line says so instead of "Đang gửi"', () => {
  const s = (over) => statusText({ points: 2, pending: 2, sending: false, offline: false, serverError: false, held: true, ...over });
  assert.equal(s({}), 'Đang giữ 2 điểm trên máy, chưa gửi');
  assert.equal(s({ points: 0 }), 'Đang giữ thao tác trên máy, chưa gửi');
  assert.equal(s({ held: false }), 'Đang gửi 2 điểm');
});

test('the held count skips taps a queued undo cancelled, and is 0 when only undos of server taps are left', () => {
  const undone = (n) => ({ ...tap(n, 1), action: 'UNDO' });
  assert.equal(heldCount([tap(1, 1), tap(2, 2)]), 2);
  assert.equal(heldCount([tap(1, 1), tap(2, 2), undone(3)]), 1);
  assert.equal(heldCount([tap(1, 1), undone(2)]), 0);
  assert.equal(heldCount([undone(1)]), 0);
  assert.equal(heldCount([undone(1), tap(2, 1)]), 1);
});
