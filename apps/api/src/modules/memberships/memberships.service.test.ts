import { describe, expect, it } from 'vitest';
import { paidAtOf } from './memberships.service.js';
import { planMembershipMerge } from './membership-merge.js';

describe('paidAtOf', () => {
  const now = new Date('2026-12-07T03:00:00Z');
  it('defaults to now and reads a day as noon in Vietnam time', () => {
    expect(paidAtOf(undefined, now)).toBe(now);
    expect(paidAtOf('2026-12-01', now).toISOString()).toBe('2026-12-01T05:00:00.000Z');
  });
  it('allows today (even later than now) but not tomorrow', () => {
    expect(() => paidAtOf('2026-12-07', now)).not.toThrow();
    expect(() => paidAtOf('2026-12-08', now)).toThrowError(/tương lai/);
  });
});

describe('planMembershipMerge', () => {
  const db = (rows: { playerId: string; year: number; status: 'PENDING' | 'PAID' | 'WAIVED' }[]) => ({ membership: { findMany: async () => rows } }) as never;
  it('moves years only the source has, prefers a decided row, and flags two decided rows', async () => {
    const plan = await planMembershipMerge(
      db([
        { playerId: 't', year: 2025, status: 'PAID' },
        { playerId: 's', year: 2025, status: 'WAIVED' },
        { playerId: 's', year: 2026, status: 'PAID' },
        { playerId: 't', year: 2027, status: 'PENDING' },
        { playerId: 's', year: 2027, status: 'PAID' },
        { playerId: 't', year: 2028, status: 'PAID' },
        { playerId: 's', year: 2028, status: 'PENDING' },
        { playerId: 't', year: 2029, status: 'PENDING' },
        { playerId: 's', year: 2029, status: 'PENDING' },
      ]),
      't',
      's',
    );
    expect(plan).toEqual({ moveYears: [2026, 2027], conflictYears: [2025] });
  });
});
