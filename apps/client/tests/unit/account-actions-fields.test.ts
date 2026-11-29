import { createClaimBody, createRegistrationBody, newProfileClaimBody } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { getDictionary } from '../../src/i18n/get-dictionary';
import {
  cancelRegistrationRaw,
  cancelRegistrationSchema,
  claimRaw,
  newProfileInvalidMessage,
  newProfileRaw,
  registrationRaw,
} from '../../src/lib/public-account/account-form-fields';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const S = '33333333-3333-4333-8333-333333333333';
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.append(key, value);
  return data;
};

describe('registrationRaw', () => {
  it('builds playerIds from playerId and partnerId', () => {
    const raw = registrationRaw(form({ subEventId: S, playerId: A, partnerId: B }), 'vi');
    expect(raw).toEqual({ subEventId: S, playerIds: [A, B], locale: 'vi' });
    expect(createRegistrationBody.safeParse(raw).success).toBe(true);
  });

  it('omits a blank partner and ignores a posted playerIds array', () => {
    const raw = registrationRaw(form({ subEventId: S, playerId: A, partnerId: '', playerIds: B, 'playerIds[]': B }), 'en');
    expect(raw.playerIds).toEqual([A]);
    expect(Object.keys(raw).sort()).toEqual(['locale', 'playerIds', 'subEventId']);
  });

  it('fails validation when the player is missing', () => {
    expect(createRegistrationBody.safeParse(registrationRaw(form({ subEventId: S }), 'vi')).success).toBe(false);
  });
});

describe('newProfileRaw', () => {
  const posted = { fullName: ' Nguyen Van A ', gender: 'MALE', birthDate: '2010-05-04', club: ' CLB X ', locale: 'vi' };

  it('keeps only fullName, gender, birthDate, club and locale', () => {
    const raw = newProfileRaw(form({ ...posted, playerId: A, isPublicProfile: 'true', userId: B }), 'vi');
    expect(Object.keys(raw).sort()).toEqual(['birthDate', 'club', 'fullName', 'gender', 'locale']);
    const parsed = newProfileClaimBody.safeParse(raw);
    expect(parsed.success && parsed.data).toEqual({ fullName: 'Nguyen Van A', gender: 'MALE', birthDate: '2010-05-04', club: 'CLB X', locale: 'vi' });
  });

  it('omits a blank club and rejects bad dates and genders', () => {
    const blank = newProfileClaimBody.safeParse(newProfileRaw(form({ ...posted, club: '   ' }), 'vi'));
    expect(blank.success && 'club' in blank.data && blank.data.club).toBeFalsy();
    for (const bad of [{ birthDate: '2010-02-30' }, { birthDate: '2999-01-01' }, { gender: 'OTHER' }, { gender: '' }, { fullName: 'A' }]) {
      expect(newProfileClaimBody.safeParse(newProfileRaw(form({ ...posted, ...bad }), 'vi')).success).toBe(false);
    }
  });

  it('maps failed keys to field copy without echoing input', () => {
    const fields = getDictionary('vi').account.newProfile.fields;
    const generic = getDictionary('vi').account.errors.generic;
    expect(newProfileInvalidMessage(['birthDate', 'fullName'], fields, generic)).toBe(`${fields.fullName} ${fields.birthDate}`);
    expect(newProfileInvalidMessage(['locale'], fields, generic)).toBe(generic);
  });
});

describe('claim and cancel fields', () => {
  it('claimRaw takes only playerId and locale', () => {
    const raw = claimRaw(form({ playerId: A, status: 'APPROVED' }), 'en');
    expect(raw).toEqual({ playerId: A, locale: 'en' });
    expect(createClaimBody.safeParse(raw).success).toBe(true);
  });

  it('cancel accepts only a UUID registration id', () => {
    expect(cancelRegistrationSchema.safeParse(cancelRegistrationRaw(form({ registrationId: A }))).success).toBe(true);
    for (const id of ['', '../x', `${A}/extra`, 'abc']) {
      expect(cancelRegistrationSchema.safeParse(cancelRegistrationRaw(form({ registrationId: id }))).success).toBe(false);
    }
  });
});
