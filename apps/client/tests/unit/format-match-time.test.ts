import { describe, expect, it } from 'vitest';
import { formatMatchTime } from '../../src/lib/format-date-time';

describe('formatMatchTime', () => {
  it('prints "dd/MM HH:mm" in Vietnamese, in the event time zone', () => {
    expect(formatMatchTime('2026-12-01T23:00:00.000Z', 'vi', 'UTC')).toBe('01/12 23:00');
    expect(formatMatchTime('2026-12-01T23:00:00.000Z', 'vi', 'Asia/Ho_Chi_Minh')).toBe('02/12 06:00');
  });

  it('prints midnight as 00:xx, never 24:xx', () => {
    expect(formatMatchTime('2026-12-01T17:05:00.000Z', 'vi', 'Asia/Ho_Chi_Minh')).toBe('02/12 00:05');
  });

  it('keeps the English locale order but the same day, month and clock', () => {
    const text = formatMatchTime('2026-12-01T23:00:00.000Z', 'en', 'UTC');
    expect(text).toContain('01/12');
    expect(text).toContain('23:00');
  });
});
