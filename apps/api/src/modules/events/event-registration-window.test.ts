import { UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { reconvertWindow, windowColumns, windowView } from './event-registration-window.js';

const vn = { opensDate: '2026-12-01', opensTime: '08:00', closesDate: '2026-12-10', closesTime: '20:00' };

describe('event registration window', () => {
  it('converts the Vietnam wall clock to UTC instants', () => {
    const columns = windowColumns(vn, 'Asia/Ho_Chi_Minh');
    expect(columns.registrationOpensAt?.toISOString()).toBe('2026-12-01T01:00:00.000Z');
    expect(columns.registrationClosesAt?.toISOString()).toBe('2026-12-10T13:00:00.000Z');
  });

  it('null clears both columns', () => {
    expect(windowColumns(null, 'UTC')).toEqual({ registrationOpensAt: null, registrationClosesAt: null });
  });

  it('is DST-safe across the New York spring-forward day', () => {
    const input = { opensDate: '2026-03-07', opensTime: '09:00', closesDate: '2026-03-08', closesTime: '09:00' };
    const columns = windowColumns(input, 'America/New_York');
    expect(columns.registrationOpensAt?.toISOString()).toBe('2026-03-07T14:00:00.000Z');
    expect(columns.registrationClosesAt?.toISOString()).toBe('2026-03-08T13:00:00.000Z');
    expect(windowView(columns, 'America/New_York')).toMatchObject(input);
  });

  it('round-trips into the view with the ISO instants', () => {
    const view = windowView(windowColumns(vn, 'Asia/Ho_Chi_Minh'), 'Asia/Ho_Chi_Minh');
    expect(view).toEqual({ ...vn, opensAt: '2026-12-01T01:00:00.000Z', closesAt: '2026-12-10T13:00:00.000Z' });
    expect(windowView({ registrationOpensAt: null, registrationClosesAt: null }, 'UTC')).toBeNull();
  });

  it('keeps the wall clock when the timezone changes', () => {
    const current = windowColumns(vn, 'Asia/Ho_Chi_Minh');
    const moved = reconvertWindow(current, 'Asia/Ho_Chi_Minh', 'Asia/Tokyo');
    expect(moved?.registrationOpensAt?.toISOString()).toBe('2026-11-30T23:00:00.000Z');
    expect(windowView(moved!, 'Asia/Tokyo')).toMatchObject(vn);
    expect(reconvertWindow(current, 'UTC', 'UTC')).toBeNull();
    expect(reconvertWindow({ registrationOpensAt: null, registrationClosesAt: null }, 'UTC', 'Asia/Tokyo')).toBeNull();
  });

  it('rejects opens == closes after conversion', () => {
    const same = { opensDate: '2026-12-01', opensTime: '08:00', closesDate: '2026-12-01', closesTime: '08:00' };
    expect(() => windowColumns(same, 'Asia/Ho_Chi_Minh')).toThrow(UnprocessableEntityException);
  });
});
