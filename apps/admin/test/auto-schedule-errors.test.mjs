import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeApplyFailure } from '../src/pages/event-hub/auto-schedule-errors.ts';
import { ApiError } from '../src/api/http-client.ts';

const failure = (status, code, message = `raw ${code}`) => describeApplyFailure(new ApiError(status, code, message));

test('a stale preview is discarded and the schedule is read again', () => {
  const result = failure(409, 'AUTO_SCHEDULE_STALE', 'Dữ liệu hoặc lịch đã thay đổi.');
  assert.deepEqual(result, { text: 'Dữ liệu hoặc lịch đã thay đổi.', discardProposal: true, refresh: true, retry: false });
});

test('a concurrent-update retry keeps the preview and never calls it stale', () => {
  const result = failure(409, 'CONCURRENT_UPDATE_RETRY', 'Lịch vừa được thay đổi đồng thời, thử lại');
  assert.equal(result.discardProposal, false);
  assert.equal(result.refresh, false);
  assert.equal(result.retry, true);
  assert.doesNotMatch(result.text, /đã thay đổi|xem gợi ý mới/i);
});

test('an unrelated 409 keeps the old handling: message shown, preview discarded, schedule refreshed', () => {
  assert.deepEqual(failure(409, 'SOMETHING_ELSE', 'Xung đột khác'), { text: 'Xung đột khác', discardProposal: true, refresh: true, retry: false });
});

test('non-409 failures show their message and keep the preview', () => {
  assert.deepEqual(failure(422, 'VALIDATION', 'Sai dữ liệu'), { text: 'Sai dữ liệu', discardProposal: false, refresh: false, retry: false });
  assert.deepEqual(describeApplyFailure(new Error('boom')), { text: 'Không áp dụng được gợi ý', discardProposal: false, refresh: false, retry: false });
});
