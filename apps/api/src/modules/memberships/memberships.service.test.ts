import { describe, expect, it } from 'vitest';
import { paidAtOf } from './memberships.service.js';
import { planMembershipMerge } from './membership-merge.js';

describe('paidAtOf', () => {
  const now = new Date('2026-12-07T03:00:00Z');
  it('defaults to now and reads a typed day as that calendar day', () => {
    expect(paidAtOf(undefined, now)).toEqual({ at: now, explicit: false });
    expect(paidAtOf('2026-12-01', now, 'Asia/Ho_Chi_Minh')).toEqual({ at: new Date('2026-12-01T12:00:00Z'), explicit: true });
  });
  it('compares days in the zone, at any hour: today passes, tomorrow does not', () => {
    const lateEvening = new Date('2026-12-07T16:30:00Z'); // 23:30 in Vietnam, still the 7th
    expect(() => paidAtOf('2026-12-07', lateEvening, 'Asia/Ho_Chi_Minh')).not.toThrow();
    expect(() => paidAtOf('2026-12-08', lateEvening, 'Asia/Ho_Chi_Minh')).toThrowError(/tương lai/);
    // The 8th begins at 17:00Z in Vietnam.
    expect(() => paidAtOf('2026-12-08', new Date('2026-12-07T17:30:00Z'), 'Asia/Ho_Chi_Minh')).not.toThrow();
  });
});

describe('planMembershipMerge', () => {
  type Row = { playerId: string; year: number; status: 'PENDING' | 'PAID' | 'WAIVED'; paymentCode: string | null };
  const db = (rows: Row[]) => ({ membership: { findMany: async () => rows } }) as never;
  const row = (playerId: string, year: number, status: Row['status'], paymentCode: string | null = null): Row => ({ playerId, year, status, paymentCode });

  it('moves years only the source has, prefers a decided row, and flags two decided rows', async () => {
    const plan = await planMembershipMerge(
      db([
        row('t', 2025, 'PAID'), row('s', 2025, 'WAIVED'),
        row('s', 2026, 'PAID'),
        row('t', 2027, 'PENDING'), row('s', 2027, 'PAID'),
        row('t', 2028, 'PAID'), row('s', 2028, 'PENDING'),
        row('t', 2029, 'PENDING'), row('s', 2029, 'PENDING'),
      ]),
      't',
      's',
    );
    expect(plan).toEqual({ moveYears: [2026, 2027], conflicts: [{ year: 2025, side: 'both' }] });
  });

  it('blocks a merge that would drop a row holding an issued code, on either side', async () => {
    const plan = await planMembershipMerge(
      db([
        row('t', 2028, 'PAID'), row('s', 2028, 'PENDING', 'KMTHVAAAAAA'),
        row('t', 2029, 'PENDING', 'KMTHVBBBBBB'), row('s', 2029, 'WAIVED'),
        row('t', 2030, 'PENDING'), row('s', 2030, 'PENDING', 'KMTHVCCCCCC'),
      ]),
      't',
      's',
    );
    expect(plan.conflicts).toEqual([{ year: 2028, side: 'source' }, { year: 2029, side: 'target' }]);
    // PENDING without a code on the target loses to a coded PENDING source row.
    expect(plan.moveYears).toEqual([2030]);
  });

  it('two coded PENDING rows conflict, and a coded target beats an uncoded source', async () => {
    const plan = await planMembershipMerge(
      db([row('t', 2031, 'PENDING', 'KMTHVAAAAAA'), row('s', 2031, 'PENDING', 'KMTHVBBBBBB'), row('t', 2032, 'PENDING', 'KMTHVCCCCCC'), row('s', 2032, 'PENDING')]),
      't',
      's',
    );
    expect(plan.conflicts).toEqual([{ year: 2031, side: 'source' }]);
    expect(plan.moveYears).toEqual([]);
  });
});
