import { describe, expect, it } from 'vitest';
import {
  currentMembershipYear,
  isMembershipValid,
  membershipCodeInText,
  membershipDayOf,
  membershipYearOf,
  normalizeMembershipCode,
  normalizeStoredMembershipCode,
} from './membership.js';
import { membershipBulkBody, membershipPaidBody, membershipWaiveBody } from './membership-contract.js';
import { membershipSettings } from './membership-settings.js';
import { normalizePaymentCode, normalizeStoredPaymentCode, paymentCodeInText } from './registration-payment.js';
import { paymentSettings } from './payment-settings.js';

const PLAYER = '5b0a3b0e-2d1f-4e0a-9d52-0c1f0a7a1111';

describe('membership year', () => {
  it('reads the DATE column as UTC (no local shift)', () => {
    expect(membershipYearOf(new Date('2026-12-31T00:00:00Z'))).toBe(2026);
    expect(membershipYearOf('2027-01-01')).toBe(2027);
  });

  it('judges the year in the zone: 31/12 23:30 UTC+7 is still the old year', () => {
    // 16:30 UTC on 31/12 is 23:30 in Vietnam, but 00:30 on 1/1 in UTC+8.
    const now = new Date('2026-12-31T16:30:00Z');
    expect(currentMembershipYear(now, 'Asia/Ho_Chi_Minh')).toBe(2026);
    expect(currentMembershipYear(now, 'Asia/Singapore')).toBe(2027);
    expect(currentMembershipYear(new Date('2026-12-31T17:30:00Z'), 'Asia/Ho_Chi_Minh')).toBe(2027);
  });

  it('falls back to Vietnam time for an unknown zone', () => {
    expect(currentMembershipYear(new Date('2026-12-31T17:30:00Z'), 'Not/AZone')).toBe(2027);
  });

  it('counts PAID and WAIVED as valid', () => {
    expect(['PAID', 'WAIVED', 'PENDING', 'NONE'].map((s) => isMembershipValid(s as 'PAID'))).toEqual([true, true, false, false]);
  });
});

describe('normalizeMembershipCode', () => {
  it.each([
    [' kmt hv 7f3k-9q ', 'KMTHV7F3K9Q'],
    ['HV7F3K9Q', 'KMTHV7F3K9Q'],
    ['KMTHV7F3K9Q', 'KMTHV7F3K9Q'],
  ])('accepts %j', (input, expected) => expect(normalizeMembershipCode(input)).toBe(expected));

  it.each([['', 'empty'], ['HV7F3K9', 'short'], ['KMTHV7F3K9', 'short with prefix'], ['7F3K9Q', 'registration body'], ['KMT7F3K9Q', 'registration code'], ['HV7F3K90', 'has zero'], ['XYZHV7F3K9Q', 'other prefix'], ['KMTHV7F3K9Q7', 'long']])(
    'rejects %j (%s)',
    (input) => expect(normalizeMembershipCode(input)).toBeNull(),
  );

  it('uses the given prefix and still finds a code of an earlier prefix as stored', () => {
    expect(normalizeMembershipCode('HV7F3K9Q', 'VTTF')).toBe('VTTFHV7F3K9Q');
    expect(normalizeMembershipCode('KMTHV7F3K9Q', 'VTTF')).toBeNull();
    expect(normalizeStoredMembershipCode('kmthv7f3k9q')).toBe('KMTHV7F3K9Q');
    expect(normalizeStoredMembershipCode('KMT7F3K9Q')).toBeNull();
  });

  it('finds the first code in a bank-statement line', () => {
    expect(membershipCodeInText('MBVCB.123 NGUYEN VAN A kmthv7f3k9q chuyen tien')).toBe('KMTHV7F3K9Q');
    expect(membershipCodeInText('KMT7F3K9Q only a registration')).toBeNull();
  });
});

describe('memo prefix setting', () => {
  it('defaults to KMT, upper-cases, and rejects bad shapes', () => {
    const { schema, defaultValue } = paymentSettings.paymentMemoPrefix;
    expect(defaultValue).toBe('KMT');
    expect(schema.parse(' vttf ')).toBe('VTTF');
    for (const bad of ['', 'A', 'ABCDEFG', 'AB-C', 'KM T', 'KMTÉ']) expect(schema.safeParse(bad).success).toBe(false);
  });

  it('registration codes follow the prefix; default output is unchanged', () => {
    expect(normalizePaymentCode('7f3k9q')).toBe('KMT7F3K9Q');
    expect(normalizePaymentCode('7f3k9q', 'VTTF')).toBe('VTTF7F3K9Q');
    expect(normalizePaymentCode('KMT7F3K9Q', 'VTTF')).toBeNull();
    expect(normalizeStoredPaymentCode('kmt-7f3k9q')).toBe('KMT7F3K9Q');
    expect(normalizeStoredPaymentCode('7F3K9Q')).toBeNull();
  });
});

describe('membership.feeVnd and bodies', () => {
  it('fee is 0..50 000 000, default 0', () => {
    const { schema, defaultValue } = membershipSettings.membershipFeeVnd;
    expect(defaultValue).toBe(0);
    expect(schema.safeParse(50_000_000).success).toBe(true);
    expect(schema.safeParse(50_000_001).success).toBe(false);
    expect(schema.safeParse(-1).success).toBe(false);
  });

  it('waive needs a note of 3+ characters; bulk is capped at 200', () => {
    expect(membershipWaiveBody.safeParse({ playerId: PLAYER, year: 2026, note: 'ab' }).success).toBe(false);
    expect(membershipWaiveBody.safeParse({ playerId: PLAYER, year: 2026, note: 'Đội tuyển' }).success).toBe(true);
    expect(membershipPaidBody.safeParse({ playerId: PLAYER, year: 1999 }).success).toBe(false);
    expect(membershipPaidBody.safeParse({ playerId: PLAYER, year: 2026, paidAt: '2026-02-30' }).success).toBe(false);
    const ids = (n: number) => Array.from({ length: n }, () => PLAYER);
    expect(membershipBulkBody.safeParse({ action: 'PAID', year: 2026, playerIds: ids(200) }).success).toBe(true);
    expect(membershipBulkBody.safeParse({ action: 'PAID', year: 2026, playerIds: ids(201) }).success).toBe(false);
    expect(membershipBulkBody.safeParse({ action: 'WAIVED', year: 2026, playerIds: ids(1) }).success).toBe(false);
  });
});

describe('boundaries and the HV guard (review L1)', () => {
  it('does not cut a code out of a longer run of letters or digits', () => {
    expect(membershipCodeInText('MBVCB.1 KMTHV2345NGUYENVANA')).toBeNull();
    expect(paymentCodeInText('MBVCB.1 KMTHV7F3K9Q NGUYEN')).toBeNull();
    expect(paymentCodeInText('MBVCB.1 kmt7f3k9q chuyen')).toBe('KMT7F3K9Q');
    expect(membershipCodeInText('x KMTHV7F3K9Q.')).toBe('KMTHV7F3K9Q');
  });

  it('refuses a memo prefix ending in HV and finds the day in the zone', () => {
    const { schema } = paymentSettings.paymentMemoPrefix;
    expect(schema.safeParse('KMTHV').success).toBe(false);
    expect(schema.safeParse('hv').success).toBe(false);
    expect(schema.safeParse('VTTF').success).toBe(true);
    const at = new Date('2026-12-07T17:30:00Z');
    expect(membershipDayOf(at, 'Asia/Ho_Chi_Minh')).toBe('2026-12-08');
    expect(membershipDayOf(at, 'UTC')).toBe('2026-12-07');
  });
});
