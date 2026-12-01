import { createRegistrationBody, type PublicRegistrationSubEvent } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { isRegistrationValid, lockedPartnerGender, needsPartner, openSubEvents } from '../../src/components/account/registration-form-state';
import { isPartnerKey, mentionsPartner, registrationRaw } from '../../src/lib/public-account/account-form-fields';

const sub = (id: string, competitorKind: 'SINGLES' | 'DOUBLES', open = true): PublicRegistrationSubEvent => ({ id, code: id, name: id, nameEn: null, competitorKind, genderRule: 'OPEN', open, feeVnd: 0 });
const subs = [sub('s1', 'SINGLES'), sub('d1', 'DOUBLES'), sub('s2', 'SINGLES', false)];

it('offers open sub-events only', () => {
  expect(openSubEvents(subs).map((s) => s.id)).toEqual(['s1', 'd1']);
});

it('needs a partner for doubles only', () => {
  expect(needsPartner(subs[1])).toBe(true);
  expect(needsPartner(subs[0])).toBe(false);
  expect(needsPartner(undefined)).toBe(false);
});

it('singles needs sub-event and own player', () => {
  expect(isRegistrationValid({ subEventId: 's1', playerId: 'p1', partnerId: '' }, subs)).toBe(true);
  expect(isRegistrationValid({ subEventId: 's1', playerId: '', partnerId: '' }, subs)).toBe(false);
  expect(isRegistrationValid({ subEventId: '', playerId: 'p1', partnerId: '' }, subs)).toBe(false);
});

it('doubles needs a partner who is not the own player', () => {
  expect(isRegistrationValid({ subEventId: 'd1', playerId: 'p1', partnerId: '' }, subs)).toBe(false);
  expect(isRegistrationValid({ subEventId: 'd1', playerId: 'p1', partnerId: 'p1' }, subs)).toBe(false);
  expect(isRegistrationValid({ subEventId: 'd1', playerId: 'p1', partnerId: 'p2' }, subs)).toBe(true);
});

it('rejects a closed or unknown sub-event', () => {
  expect(isRegistrationValid({ subEventId: 's2', playerId: 'p1', partnerId: '' }, subs)).toBe(false);
  expect(isRegistrationValid({ subEventId: 'zz', playerId: 'p1', partnerId: '' }, subs)).toBe(false);
});

const TODAY = '2026-12-01';
const typed = { fullName: 'Trần Văn Mới', gender: 'MALE', birthDate: '2008-03-09', club: '', consent: true };
const doublesValues = (proposed: Partial<typeof typed> | null, partnerId = '') => ({ subEventId: 'd1', playerId: 'p1', partnerId, proposed: proposed ? { ...typed, ...proposed } : null });

describe('typed partner (no profile)', () => {
  it('doubles accepts a complete typed partner instead of a picked one; the club stays optional', () => {
    expect(isRegistrationValid(doublesValues({}), subs, TODAY)).toBe(true);
    expect(isRegistrationValid(doublesValues({ club: 'CLB X' }), subs, TODAY)).toBe(true);
  });

  it('needs the full name, a gender, a real birth date not in the future, and the consent tick', () => {
    for (const missing of [{ fullName: ' ' }, { fullName: 'A' }, { gender: '' }, { birthDate: '' }, { birthDate: '2027-01-01' }, { birthDate: '2008-02-30' }, { consent: false }]) {
      expect(isRegistrationValid(doublesValues(missing), subs, TODAY), JSON.stringify(missing)).toBe(false);
    }
  });

  it('refuses text the API refuses (bidi control in the name, control character in the club)', () => {
    expect(isRegistrationValid(doublesValues({ fullName: 'Trần\u202eVăn Mới' }), subs, TODAY)).toBe(false);
    expect(isRegistrationValid(doublesValues({ club: 'CLB\u0007' }), subs, TODAY)).toBe(false);
  });

  it('trims before the safe-text check, as the API does: a tab around the name is fine', () => {
    expect(isRegistrationValid(doublesValues({ fullName: '\tTrần Văn Mới\t', club: ' CLB X\t' }), subs, TODAY)).toBe(true);
  });

  it('a picked partner and an open disclosure exclude each other', () => {
    expect(isRegistrationValid(doublesValues({}, 'p2'), subs, TODAY)).toBe(false);
    expect(isRegistrationValid(doublesValues(null, 'p2'), subs, TODAY)).toBe(true);
  });

  it('presets the gender of a men or women sub-event and leaves mixed and open free', () => {
    expect(lockedPartnerGender({ genderRule: 'MEN' })).toBe('MALE');
    expect(lockedPartnerGender({ genderRule: 'WOMEN' })).toBe('FEMALE');
    expect(lockedPartnerGender({ genderRule: 'MIXED' })).toBeUndefined();
    expect(lockedPartnerGender({ genderRule: 'OPEN' })).toBeUndefined();
    expect(lockedPartnerGender(undefined)).toBeUndefined();
  });
});

describe('registrationRaw with a typed partner', () => {
  const A = '11111111-1111-4111-8111-111111111111';
  const S = '33333333-3333-4333-8333-333333333333';
  const form = (values: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(values)) data.append(key, value);
    return data;
  };
  const posted = { subEventId: S, playerId: A, partnerMode: 'typed', partnerFullName: ' Trần Văn Mới ', partnerGender: 'MALE', partnerBirthDate: '2008-03-09', partnerClub: ' ', partnerConsent: 'on' };

  it('builds partner from the prefixed fields and sends one playerId', () => {
    const raw = registrationRaw(form(posted), 'vi');
    expect(raw.playerIds).toEqual([A]);
    const parsed = createRegistrationBody.safeParse(raw);
    expect(parsed.success && parsed.data.partner).toEqual({ fullName: 'Trần Văn Mới', gender: 'MALE', birthDate: '2008-03-09', consent: true });
  });

  it('builds nothing without the open marker or the consent tick, and drops a posted partnerId next to a typed partner', () => {
    expect('partner' in registrationRaw(form({ ...posted, partnerMode: '' }), 'vi')).toBe(false);
    expect('partner' in registrationRaw(form({ ...posted, partnerConsent: '' }), 'vi')).toBe(false);
    expect('partner' in registrationRaw(form({ subEventId: S, playerId: A, partnerId: A }), 'vi')).toBe(false);
    expect(registrationRaw(form({ ...posted, partnerId: A }), 'vi').playerIds).toEqual([A]);
  });

  it('does not read a forged partner field', () => {
    const raw = registrationRaw(form({ ...posted, partner: '{"consent":true}' }), 'vi');
    expect(Object.keys(raw.partner ?? {}).sort()).toEqual(['birthDate', 'club', 'consent', 'fullName', 'gender']);
  });
});

describe('partner errors of the registration action', () => {
  it('knows the keys of a typed partner, nested ones included', () => {
    expect(['partner', 'partner.fullName', 'partner.consent'].every(isPartnerKey)).toBe(true);
    expect(['playerIds', 'subEventId', 'partnerId', 'partnership'].some(isPartnerKey)).toBe(false);
  });

  it('reads partner keys out of an API 422 body, as a list or as a map', () => {
    expect(mentionsPartner({ error: { fields: ['subEventId', 'partner.birthDate'] } })).toBe(true);
    expect(mentionsPartner({ error: { fields: { 'partner.fullName': 'x' } } })).toBe(true);
    expect(mentionsPartner({ error: { fields: ['subEventId'] } })).toBe(false);
    expect(mentionsPartner({ error: { code: 'REGISTRATION_EXISTS' } })).toBe(false);
    expect(mentionsPartner(null)).toBe(false);
  });
});
