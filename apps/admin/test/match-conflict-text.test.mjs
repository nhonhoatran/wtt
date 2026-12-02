import assert from 'node:assert/strict';
import { test } from 'node:test';
import { amendedByLine, conflictLines, officialByLine } from '../src/pages/results/match-conflict-text.ts';

// The page passes timeInZone; here the same wall clock for the event's zone.
const clock = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false });
const timeAt = (iso) => clock.format(new Date(iso));
const games = [
  { score1: 11, score2: 9 },
  { score1: 11, score2: 7 },
  { score1: 11, score2: 5 },
];
// 07:05 UTC is 14:05 in Ho Chi Minh.
const official = { status: 'OFFICIAL', games, games1: 3, games2: 0, officialAt: '2026-12-01T07:05:00.000Z', officialBy: { name: 'Trọng tài B' } };

test('an official copy lists score, games, who and when, with an en dash and ", "', () => {
  const lines = conflictLines(official, [{ score1: 11, score2: 3 }, { score1: 9, score2: 11 }], timeAt);
  assert.equal(lines.saved, 'Đã lưu: 3–0 (11–9, 11–7, 11–5) · Trọng tài B 14:05');
  assert.equal(lines.typed, 'Bạn nhập: 11–3, 9–11');
});

test('an official copy without a known name still gives the time', () => {
  assert.equal(conflictLines({ ...official, officialBy: null }, [], timeAt).saved, 'Đã lưu: 3–0 (11–9, 11–7, 11–5) · 14:05');
});

test('a walkover or retirement names its result type and never prints empty brackets', () => {
  const walkover = { status: 'OFFICIAL', games: [], games1: 0, games2: 2, resultLabel: 'Không đến', officialAt: official.officialAt, officialBy: null };
  assert.equal(conflictLines(walkover, [], timeAt).saved, 'Đã lưu: Không đến 0–2 · 14:05');
  const retired = { ...official, games: games.slice(0, 1), games1: 0, games2: 1, resultLabel: 'Bỏ cuộc giữa trận' };
  assert.equal(conflictLines(retired, [], timeAt).saved, 'Đã lưu: Bỏ cuộc giữa trận 0–1 (11–9) · Trọng tài B 14:05');
});

test('a live copy is "Đã lưu tạm" with no name', () => {
  const live = { status: 'LIVE', games: games.slice(0, 2), games1: null, games2: null, officialAt: null, officialBy: null };
  const lines = conflictLines(live, [], timeAt);
  assert.equal(lines.saved, 'Đã lưu tạm: 11–9, 11–7');
  assert.equal(lines.typed, 'Bạn nhập: chưa có ván nào');
});

test('the official line says when, then who, or only when, or nothing', () => {
  assert.equal(officialByLine(official, timeAt), 'Chốt lúc 14:05 bởi Trọng tài B');
  assert.equal(officialByLine({ ...official, officialBy: null }, timeAt), 'Chốt lúc 14:05');
  assert.equal(officialByLine({ officialAt: null, officialBy: null }, timeAt), null);
});

test('the amended line says when and by whom; without a name only the time; null when never amended', () => {
  assert.equal(amendedByLine({ amendedAt: '2026-12-01T07:05:00.000Z', amendedBy: { name: 'Tổng trọng tài C' } }, timeAt), 'Sửa lúc 14:05 bởi Tổng trọng tài C');
  assert.equal(amendedByLine({ amendedAt: '2026-12-01T07:05:00.000Z', amendedBy: null }, timeAt), 'Sửa lúc 14:05');
  assert.equal(amendedByLine({ amendedAt: null, amendedBy: null }, timeAt), null);
});
