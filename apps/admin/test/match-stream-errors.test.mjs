import assert from 'node:assert/strict';
import { test } from 'node:test';
import { streamFieldErrors } from '../src/pages/results/match-stream-errors.ts';
import { ApiError } from '../src/api/http-client.ts';

const problem = (errors) => ({ text: 'Dữ liệu không hợp lệ', error: new ApiError(422, 'VALIDATION_FAILED', 'Dữ liệu không hợp lệ', errors) });

test('no failure, no errors', () => {
  assert.deepEqual(streamFieldErrors(null), {});
});

test('the url message lands on the url input only', () => {
  assert.deepEqual(streamFieldErrors(problem({ streamUrl: 'Chỉ nhận link YouTube, Facebook hoặc TikTok (https://)' })), { url: 'Chỉ nhận link YouTube, Facebook hoặc TikTok (https://)', label: undefined });
});

test('the label message lands on the label input only', () => {
  assert.deepEqual(streamFieldErrors(problem({ streamLabel: 'Nhãn tối đa 60 ký tự' })), { url: undefined, label: 'Nhãn tối đa 60 ký tự' });
});

test('a failure without field errors falls back to the problem text', () => {
  assert.deepEqual(streamFieldErrors({ text: 'Trận BYE không có link trực tiếp', error: new ApiError(409, 'MATCH_STATE_INVALID', 'x') }), { general: 'Trận BYE không có link trực tiếp' });
  assert.deepEqual(streamFieldErrors({ text: 'Mất kết nối', error: new Error('offline') }), { general: 'Mất kết nối' });
});
