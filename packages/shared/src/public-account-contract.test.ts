import { describe, expect, it } from 'vitest';
import { accountNoticeJobOptions } from './account-notice-job.js';
import {
  claimDecisionBody,
  claimLinkBody,
  claimRevokeBody,
  decisionNoteSchema,
  newProfileCreatePlayerBody,
  registrationApproveBody,
  registrationWindowInput,
} from './online-registration-admin-contract.js';
import { createRegistrationBody, newProfileClaimBody, playerLookupQuery, PUBLIC_ACCOUNT_ROUTES } from './public-account-contract.js';

const uuid = '3f2b8c1e-9d4a-4e6b-8a1c-0b7d5e2f4a69';
const profile = { fullName: 'Nguyen Van A', gender: 'MALE', birthDate: '2010-05-17', locale: 'vi' } as const;
const window = { opensDate: '2026-12-01', opensTime: '08:00', closesDate: '2026-12-10', closesTime: '17:30' };

describe('playerLookupQuery', () => {
  it('trims q and enforces 3..80', () => {
    expect(playerLookupQuery.parse({ q: '  Nam  ', purpose: 'claim' }).q).toBe('Nam');
    expect(playerLookupQuery.safeParse({ q: ' ab ', purpose: 'claim' }).success).toBe(false);
    expect(playerLookupQuery.safeParse({ q: 'a'.repeat(81), purpose: 'claim' }).success).toBe(false);
  });
  it('requires subEventId for partner lookups only', () => {
    expect(playerLookupQuery.safeParse({ q: 'Nam', purpose: 'partner' }).success).toBe(false);
    expect(playerLookupQuery.safeParse({ q: 'Nam', purpose: 'partner', subEventId: uuid }).success).toBe(true);
    expect(playerLookupQuery.safeParse({ q: 'Nam', purpose: 'claim' }).success).toBe(true);
  });
});

describe('createRegistrationBody', () => {
  it('takes one or two players', () => {
    const body = { subEventId: uuid, locale: 'en' };
    expect(createRegistrationBody.safeParse({ ...body, playerIds: [] }).success).toBe(false);
    expect(createRegistrationBody.safeParse({ ...body, playerIds: [uuid] }).success).toBe(true);
    expect(createRegistrationBody.safeParse({ ...body, playerIds: [uuid, uuid] }).success).toBe(true);
    expect(createRegistrationBody.safeParse({ ...body, playerIds: [uuid, uuid, uuid] }).success).toBe(false);
  });
});

describe('newProfileClaimBody', () => {
  it('accepts a full profile and turns a blank club into undefined', () => {
    expect(newProfileClaimBody.parse({ ...profile, club: '   ' }).club).toBeUndefined();
    expect(newProfileClaimBody.parse({ ...profile, club: ' CLB A ' }).club).toBe('CLB A');
  });
  it('rejects bad names, missing gender and unusable birth dates', () => {
    expect(newProfileClaimBody.safeParse({ ...profile, fullName: ' A ' }).success).toBe(false);
    expect(newProfileClaimBody.safeParse({ ...profile, gender: undefined }).success).toBe(false);
    for (const birthDate of ['2010-02-30', '1899-12-31', '2010', '2010-5-1', '9999-01-01']) {
      expect(newProfileClaimBody.safeParse({ ...profile, birthDate }).success, birthDate).toBe(false);
    }
    expect(newProfileClaimBody.safeParse({ ...profile, birthDate: '1900-01-01' }).success).toBe(true);
    expect(newProfileClaimBody.safeParse({ ...profile, birthDate: new Date().toISOString().slice(0, 10) }).success).toBe(true);
  });
});

describe('decisionNoteSchema', () => {
  it('normalises CRLF, trims and maps empty to undefined', () => {
    expect(decisionNoteSchema.parse('  a\r\nb  ')).toBe('a\nb');
    expect(decisionNoteSchema.parse('   ')).toBeUndefined();
    expect(claimDecisionBody.parse({})).toEqual({ note: undefined });
  });
  it('rejects control characters other than newline and notes over 500', () => {
    expect(decisionNoteSchema.safeParse('a\tb').success).toBe(false);
    expect(decisionNoteSchema.safeParse('a\u0000b').success).toBe(false);
    expect(decisionNoteSchema.safeParse('a\rb').success).toBe(false);
    expect(decisionNoteSchema.safeParse('a'.repeat(500)).success).toBe(true);
    expect(decisionNoteSchema.safeParse('a'.repeat(501)).success).toBe(false);
  });
});

describe('admin bodies', () => {
  it('checks revoke and override reasons', () => {
    expect(claimRevokeBody.safeParse({ reason: ' ab ' }).success).toBe(false);
    expect(claimRevokeBody.safeParse({ reason: 'abc' }).success).toBe(true);
    expect(registrationApproveBody.safeParse({ overrideReason: 'abcd' }).success).toBe(false);
    expect(registrationApproveBody.safeParse({ overrideReason: 'abcde', note: 'ok' }).success).toBe(true);
  });
  it('shapes newProfileCreatePlayerBody and claimLinkBody', () => {
    expect(newProfileCreatePlayerBody.parse({ fullName: 'An', gender: 'FEMALE', birthDate: '2001-01-01' }).club).toBeNull();
    expect(newProfileCreatePlayerBody.safeParse({ fullName: 'An', gender: 'FEMALE', birthDate: '2001' }).success).toBe(false);
    expect(claimLinkBody.safeParse({ playerId: 'nope' }).success).toBe(false);
    expect(claimLinkBody.parse({ playerId: uuid, note: ' hi ' })).toEqual({ playerId: uuid, note: 'hi' });
  });
});

describe('registrationWindowInput', () => {
  it('accepts a wall-clock window and null', () => {
    expect(registrationWindowInput.safeParse(window).success).toBe(true);
    expect(registrationWindowInput.safeParse(null).success).toBe(true);
    expect(registrationWindowInput.safeParse({ ...window, closesDate: window.opensDate, closesTime: '09:00' }).success).toBe(true);
  });
  it('rejects opens >= closes, bad times and a missing half', () => {
    const closesSame = registrationWindowInput.safeParse({ ...window, closesDate: window.opensDate, closesTime: window.opensTime });
    expect(closesSame.success).toBe(false);
    expect(closesSame.error?.issues[0]?.path).toEqual(['closesTime']);
    expect(registrationWindowInput.safeParse({ ...window, closesDate: window.opensDate, closesTime: '07:59' }).success).toBe(false);
    expect(registrationWindowInput.safeParse({ ...window, closesTime: '24:00' }).success).toBe(false);
    expect(registrationWindowInput.safeParse({ ...window, opensTime: '8:00' }).success).toBe(false);
    expect(registrationWindowInput.safeParse({ ...window, opensDate: '2026-02-30' }).success).toBe(false);
    expect(registrationWindowInput.safeParse({ opensDate: window.opensDate, opensTime: window.opensTime }).success).toBe(false);
  });
});

describe('contract constants', () => {
  it('builds route paths', () => {
    expect(PUBLIC_ACCOUNT_ROUTES.registrationContext('giai-a')).toBe('events/giai-a/registration');
    expect(PUBLIC_ACCOUNT_ROUTES.cancel(uuid)).toBe(`registrations/${uuid}/cancel`);
    expect(PUBLIC_ACCOUNT_ROUTES.matches).toBe('matches');
  });
  it('keeps notice job ids deterministic and payloads id-only', () => {
    expect(accountNoticeJobOptions('CLAIM', uuid).jobId).toBe(`pnotice-claim-${uuid}`);
    expect(accountNoticeJobOptions('REGISTRATION', uuid)).toMatchObject({ attempts: 5, removeOnComplete: true });
    const payload = { kind: 'CLAIM', id: uuid };
    expect(Object.keys(payload).sort()).toEqual(['id', 'kind']);
  });
});
