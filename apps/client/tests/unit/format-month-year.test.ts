import { describe, expect, it } from 'vitest';
import { formatMonthYear } from '../../src/lib/format-date-time';

describe('formatMonthYear', () => {
  it('writes month and year of a calendar date, not shifted by the server time zone', () => {
    expect(formatMonthYear('2026-03-01', 'vi')).toBe('03/2026');
    expect(formatMonthYear('2026-12-31', 'en')).toBe('12/2026');
  });
});
