import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeProblem } from '../src/api/api-problem.ts';
import { ApiError } from '../src/api/http-client.ts';

const kindOf = (status, code) => describeProblem(new ApiError(status, code, `raw ${code}`)).kind;

test('each status maps to one kind', () => {
  assert.equal(kindOf(0, 'NETWORK_ERROR'), 'offline');
  assert.equal(kindOf(0, 'TIMEOUT'), 'timeout');
  assert.equal(kindOf(0, 'SOMETHING'), 'error');
  assert.equal(kindOf(401, 'SESSION_IDLE_TIMEOUT'), 'signed-out');
  assert.equal(kindOf(409, 'CLAIM_NOT_PENDING'), 'conflict');
  assert.equal(kindOf(400, 'VALIDATION'), 'invalid');
  assert.equal(kindOf(422, 'RULES'), 'invalid');
  assert.equal(kindOf(403, 'FORBIDDEN'), 'error');
  assert.equal(kindOf(500, 'HTTP_500'), 'error');
});

test('text is the server message unless the screen maps the code', () => {
  const error = new ApiError(409, 'CLAIM_NOT_PENDING', 'raw');
  assert.equal(describeProblem(error).text, 'raw');
  const problem = describeProblem(error, { CLAIM_NOT_PENDING: 'Yêu cầu này đã được xử lý.', OTHER: 'x' });
  assert.equal(problem.text, 'Yêu cầu này đã được xử lý.');
  assert.equal(problem.code, 'CLAIM_NOT_PENDING');
  assert.equal(problem.error, error);
  assert.equal(describeProblem(new ApiError(500, 'HTTP_500', 'raw'), { CLAIM_NOT_PENDING: 'x' }).text, 'raw');
});

test('anything that is not an ApiError is a generic error', () => {
  for (const value of [new Error('boom'), 'text', null, undefined, { statusCode: 401 }]) {
    const problem = describeProblem(value, { UNKNOWN: 'mapped?' });
    assert.equal(problem.kind, 'error');
    assert.equal(problem.code, 'UNKNOWN');
    assert.equal(problem.error, value);
  }
  assert.equal(describeProblem(new Error('boom')).text, 'Không thực hiện được');
});
