import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../src/api/http-client.ts';
import { asLiveState, backoffMs, isOlder, isStopStatus, planAfterError, retryDelayMs } from '../src/pages/umpire/live-point-flush-plan.ts';

const state = { mode: 'POINT', status: 'LIVE', version: 4, format: { bestOf: 3, pointsPerGame: 11, winBy: 2 }, games: [], current: { gameNo: 1, score1: 3, score2: 2 }, lastSeq: 5, decided: false, recentKeys: [], canEnter: true };
const fail = (statusCode, code, extra = {}) => ({ statusCode, code, message: `msg ${code}`, ...extra });
const item = (n, action = 'POINT') => ({ clientKey: `k${n}`, expectedSeq: n, gameNo: 1, action, side: 1 });
/** The first `n` queue items were in the failed request. */
const plan = (error, queue, n) => planAfterError(error, queue, new Set(queue.slice(0, n).map((i) => i.clientKey)));
const q = (n) => Array.from({ length: n }, (_, i) => item(i));

test('backoff doubles from 1 s and stops at 15 s; Retry-After is never undercut', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map(backoffMs), [1000, 2000, 4000, 8000, 15000, 15000, 15000]);
  assert.equal(retryDelayMs(0, 30), 30_000);
  assert.equal(retryDelayMs(3, 2), 8000);
  assert.equal(retryDelayMs(1), 2000);
});

test('network, timeout, busy and gateway failures keep the queue and retry', () => {
  for (const e of [fail(0, 'NETWORK_ERROR'), fail(0, 'TIMEOUT'), fail(502, 'HTTP_502'), fail(429, 'TOO_MANY_REQUESTS'), fail(401, 'UNAUTHENTICATED'), fail(409, 'CONCURRENT_UPDATE_RETRY')]) {
    assert.deepEqual(plan(e, q(3), 3), { kind: 'retry' }, e.code);
  }
});

test('a sequence conflict resyncs from the 409 state and reports the dropped taps (no retry, no loop)', () => {
  const outcome = plan(fail(409, 'POINT_SEQ_CONFLICT', { state }), q(4), 4);
  assert.equal(outcome.kind, 'resync');
  assert.equal(outcome.state, state);
  assert.match(outcome.notice, /bỏ 4 điểm chưa gửi/);
  assert.equal(plan(fail(409, 'POINT_GAME_MISMATCH'), [], 0).state, null);
  assert.doesNotMatch(plan(fail(409, 'POINT_SEQ_CONFLICT', { state }), [], 0).notice, /Đã bỏ/);
});

test('decided and nothing-to-undo conflicts resync with their own text', () => {
  assert.match(plan(fail(409, 'MATCH_ALREADY_DECIDED', { state }), q(2), 2).notice, /đủ ván thắng.*2 điểm/);
  assert.match(plan(fail(409, 'NOTHING_TO_UNDO'), q(1), 1).notice, /hoàn tác/);
});

test('mode off, unsupported, invalid state, 403 and 404 stop sending for good', () => {
  for (const e of [fail(409, 'LIVE_SCORING_OFF'), fail(409, 'LIVE_SCORING_UNSUPPORTED'), fail(409, 'MATCH_STATE_INVALID'), fail(403, 'MATCH_NOT_ASSIGNED'), fail(404, 'MATCH_NOT_FOUND')]) {
    const outcome = plan(e, q(1), 1);
    assert.equal(outcome.kind, 'stop', e.code);
    assert.equal(outcome.notice, `msg ${e.code}`);
  }
  assert.equal(isStopStatus(403), true);
  assert.equal(isStopStatus(404), false);
  assert.equal(isStopStatus(404, 'MATCH_NOT_FOUND'), true);
  assert.equal(isStopStatus(404, 'HTTP_404'), false);
  assert.equal(isStopStatus(500), false);
});

test('a refused edit-game drops only that item and what follows; the taps before it stay', () => {
  const queue = [item(0), item(1), item(2, 'SET'), item(3)];
  const outcome = plan(fail(422, 'SCORE_INVALID'), queue, 4);
  assert.equal(outcome.kind, 'trim');
  assert.equal(outcome.keep, 2);
  assert.match(outcome.notice, /Tỷ số sửa bị từ chối/);
  assert.match(outcome.notice, /bỏ 2 thao tác/);
  assert.equal(plan(fail(422, 'SCORE_INVALID'), [item(0), item(1)], 2).kind, 'resync');
});

test('a proxy or deploy 404 is transient: the queue is kept and sent again', () => {
  assert.deepEqual(plan(fail(404, 'HTTP_404'), q(2), 2), { kind: 'retry' });
});

test('a refused SET is trimmed only when it is in the failed request and in the game the server named', () => {
  const queue = [item(0), item(1, 'SET'), item(2)];
  // A 422 from a POINT: the earlier SET is not the culprit.
  assert.equal(plan(fail(422, 'SCORE_INVALID', { issueGame: 2 }), queue, 3).kind, 'resync');
  // The queue was pruned while the request was in flight: the SET is new, not part of the request.
  assert.equal(plan(fail(422, 'SCORE_INVALID'), [item(1, 'SET'), item(2)], 0).kind, 'resync');
  const hit = plan(fail(422, 'SCORE_INVALID', { issueGame: 1 }), queue, 3);
  assert.equal(hit.kind, 'trim');
  assert.equal(hit.keep, 1);
});

test('a refused tap after "Kết thúc trận" holds the queue (nothing is dropped) and carries the server state', () => {
  const outcome = plan(fail(409, 'MATCH_FINISHED', { state }), q(2), 2);
  assert.equal(outcome.kind, 'hold');
  assert.equal(outcome.state.lastSeq, 5);
  assert.equal(plan(fail(409, 'MATCH_FINISHED', { state: { junk: 1 } }), q(2), 2).state, null);
});

test('a finished match is held, not stopped: only the stop codes end sending', () => {
  assert.equal(plan(fail(409, 'MATCH_FINISHED'), q(3), 3).kind, 'hold');
  assert.equal(plan(fail(409, 'POINT_SEQ_CONFLICT', { state }), q(3), 3).kind, 'resync');
  assert.equal(plan(fail(409, 'MATCH_STATE_INVALID', { state }), q(3), 3).kind, 'stop');
});

test('a slow read behind what the phone already applied is ignored', () => {
  assert.equal(isOlder({ lastSeq: 4, version: 4 }, state), true);
  assert.equal(isOlder({ lastSeq: 5, version: 3 }, state), true);
  assert.equal(isOlder({ lastSeq: 5, version: 4 }, state), false);
  assert.equal(isOlder({ lastSeq: 6, version: 4 }, state), false);
  assert.equal(isOlder({ lastSeq: 0, version: 0 }, null), false);
});

test('only a full state object is trusted', () => {
  assert.equal(asLiveState(state), state);
  for (const bad of [null, undefined, 'x', {}, { games: [] }, { ...state, format: null }]) assert.equal(asLiveState(bad), null);
});

test('ApiError carries the 409 state', () => {
  const error = new ApiError(409, 'POINT_SEQ_CONFLICT', 'x', undefined, undefined, undefined, undefined, undefined, state);
  assert.equal(plan(error, q(1), 1).state, state);
});
