import { describe, expect, it } from 'vitest';
import { lifecycleFromDates, todayInTimezone } from './lifecycle-from-dates.js';

const base = { startDate: '2026-12-01', endDate: '2026-12-03', isCancelled: false };

describe('lifecycleFromDates', () => {
  it('derives upcoming / ongoing / completed from the dates', () => {
    expect(lifecycleFromDates({ ...base, today: '2026-11-30' })).toBe('UPCOMING');
    expect(lifecycleFromDates({ ...base, today: '2026-12-01' })).toBe('ONGOING');
    expect(lifecycleFromDates({ ...base, today: '2026-12-03' })).toBe('ONGOING');
    expect(lifecycleFromDates({ ...base, today: '2026-12-04' })).toBe('COMPLETED');
  });

  it('reports cancelled regardless of dates', () => {
    expect(lifecycleFromDates({ ...base, isCancelled: true, today: '2026-12-02' })).toBe('CANCELLED');
  });
});

describe('todayInTimezone', () => {
  it('uses the calendar date of the given timezone', () => {
    const instant = new Date('2026-11-30T18:30:00Z');
    expect(todayInTimezone('Asia/Ho_Chi_Minh', instant)).toBe('2026-12-01');
    expect(todayInTimezone('UTC', instant)).toBe('2026-11-30');
  });
});

describe('todayInTimezone across boundaries', () => {
  it('flips the day exactly at local midnight, including the UTC boundary', () => {
    expect(todayInTimezone('UTC', new Date('2026-12-04T23:59:59Z'))).toBe('2026-12-04');
    expect(todayInTimezone('UTC', new Date('2026-12-05T00:00:00Z'))).toBe('2026-12-05');
    expect(todayInTimezone('Asia/Ho_Chi_Minh', new Date('2026-12-04T16:59:59Z'))).toBe('2026-12-04');
    expect(todayInTimezone('Asia/Ho_Chi_Minh', new Date('2026-12-04T17:00:00Z'))).toBe('2026-12-05');
  });

  it('follows the daylight-saving shift of the zone', () => {
    // New York springs forward at 07:00Z on 2026-03-08 and falls back at 06:00Z on 2026-11-01.
    expect(todayInTimezone('America/New_York', new Date('2026-03-08T04:59:59Z'))).toBe('2026-03-07');
    expect(todayInTimezone('America/New_York', new Date('2026-03-08T05:00:00Z'))).toBe('2026-03-08');
    expect(todayInTimezone('America/New_York', new Date('2026-11-01T03:59:59Z'))).toBe('2026-10-31');
    expect(todayInTimezone('America/New_York', new Date('2026-11-01T04:00:00Z'))).toBe('2026-11-01');
  });

  it('rejects an unknown zone or an invalid instant instead of returning a wrong day', () => {
    expect(() => todayInTimezone('Mars/Base', new Date('2026-12-04T00:00:00Z'))).toThrow(RangeError);
    expect(() => todayInTimezone('UTC', new Date('not a date'))).toThrow(RangeError);
  });
});
