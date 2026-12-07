import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../src/api/http-client.ts';
import { asLiveState, backoffMs, planAfterError } from '../src/pages/umpire/live-point-flush-plan.ts';

const state = { mode: 'POINT', status: 'LIVE', version: 4, format: { bestOf: 3, pointsPerGame: 11, winBy: 2 }, games: [], current: { gameNo: 1, score1: 3, score2: 2 }, lastSeq: 5, decided: false, canEnter: true };
const fail = (statusCode, code, extra = {}) => ({ statusCode, code, message: `msg ${code}`, ...extra });

test('backoff doubles from 1 s and stops at 15 s', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map(backoffMs), [1000, 2000, 4000, 8000, 15000, 15000, 15000]);
});

test('network, timeout, busy and gateway failures keep the queue and retry', () => {
  for (const e of [fail(0, 'NETWORK_ERROR'), fail(0, 'TIMEOUT'), fail(502, 'HTTP_502'), fail(429, 'TOO_MANY_REQUESTS'), fail(401, 'UNAUTHENTICATED'), fail(409, 'CONCURRENT_UPDATE_RETRY')]) {
    assert.deepEqual(planAfterError(e, 3), { kind: 'retry' }, e.code);
  }
});

test('a sequence conflict resyncs from the 409 state and reports the dropped taps (no retry, no loop)', () => {
  const outcome = planAfterError(fail(409, 'POINT_SEQ_CONFLICT', { state }), 4);
  assert.equal(outcome.kind, 'resync');
  assert.equal(outcome.state, state);
  assert.match(outcome.notice, /bỏ 4 điểm chưa gửi/);
  assert.equal(planAfterError(fail(409, 'POINT_GAME_MISMATCH'), 0).state, null);
  assert.doesNotMatch(planAfterError(fail(409, 'POINT_SEQ_CONFLICT', { state }), 0).notice, /Đã bỏ/);
});

test('decided and nothing-to-undo conflicts resync with their own text', () => {
  assert.match(planAfterError(fail(409, 'MATCH_ALREADY_DECIDED', { state }), 2).notice, /đủ ván thắng.*2 điểm/);
  assert.match(planAfterError(fail(409, 'NOTHING_TO_UNDO'), 1).notice, /hoàn tác/);
});

test('mode off, unsupported, invalid state and permission errors stop sending', () => {
  for (const e of [fail(409, 'LIVE_SCORING_OFF'), fail(409, 'LIVE_SCORING_UNSUPPORTED'), fail(409, 'MATCH_STATE_INVALID'), fail(403, 'MATCH_NOT_ASSIGNED'), fail(404, 'NOT_FOUND')]) {
    const outcome = planAfterError(e, 1);
    assert.equal(outcome.kind, 'stop', e.code);
    assert.equal(outcome.notice, `msg ${e.code}`);
  }
});

test('a validation error resyncs instead of retrying forever', () => {
  assert.equal(planAfterError(fail(422, 'SCORE_INVALID'), 0).kind, 'resync');
});

test('only a full state object is trusted', () => {
  assert.equal(asLiveState(state), state);
  for (const bad of [null, undefined, 'x', {}, { games: [] }, { ...state, format: null }]) assert.equal(asLiveState(bad), null);
});

test('ApiError carries the 409 state', () => {
  const error = new ApiError(409, 'POINT_SEQ_CONFLICT', 'x', undefined, undefined, undefined, undefined, undefined, state);
  assert.equal(planAfterError(error, 1).state, state);
});
