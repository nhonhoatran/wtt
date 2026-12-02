import { createRegistrationBody, type PublicRegistrationSubEvent, type RegistrationQuestion } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { answerError, isRegistrationValid, lockedPartnerGender, needsPartner, openSubEvents } from '../../src/components/account/registration-form-state';
import { answerErrorsOf, isPartnerKey, mentionsPartner, registrationRaw } from '../../src/lib/public-account/account-form-fields';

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

const q = (id: string, type: RegistrationQuestion['type'], extra: Partial<RegistrationQuestion> = {}): RegistrationQuestion => ({ id, label: id, type, required: false, ...extra });
const SIZE = q('size0001', 'CHOICE', { required: true, options: ['S', 'M'] });
const PHONE = q('phone001', 'PHONE');
const AGREE = q('agree001', 'YES_NO', { required: true });

describe('answers in the submit gate', () => {
  const base = { subEventId: 's1', playerId: 'p1', partnerId: '' };
  it('blocks a missing required answer and passes once it is given; optional ones never block', () => {
    expect(isRegistrationValid({ ...base, questions: [SIZE, PHONE], answers: {} }, subs)).toBe(false);
    expect(isRegistrationValid({ ...base, questions: [SIZE, PHONE], answers: { size0001: 'M' } }, subs)).toBe(true);
    expect(isRegistrationValid({ ...base, questions: [AGREE], answers: { agree001: false } }, subs)).toBe(false);
    expect(isRegistrationValid({ ...base, questions: [AGREE], answers: { agree001: true } }, subs)).toBe(true);
    expect(isRegistrationValid({ ...base }, subs)).toBe(true);
  });

  it('judges each type the way the API does', () => {
    expect(answerError(SIZE, 'XL')).toBe('invalid');
    expect(answerError(SIZE, '   ')).toBe('required');
    expect(answerError(PHONE, '')).toBeUndefined();
    expect(answerError(PHONE, '0912 345.678')).toBeUndefined();
    expect(answerError(PHONE, '+84912345678')).toBeUndefined();
    expect(answerError(PHONE, '12345')).toBe('invalid');
    expect(answerError(q('text0001', 'TEXT'), 'a'.repeat(201))).toBe('too_long');
    expect(answerError(q('para0001', 'PARAGRAPH'), 'dòng một\ndòng hai\ttab')).toBeUndefined();
    expect(answerError(q('text0001', 'TEXT'), 'x\u202ey')).toBe('invalid');
  });
});

describe('registrationRaw answers', () => {
  const S1 = '33333333-3333-4333-8333-333333333333';
  const A = '11111111-1111-4111-8111-111111111111';
  const form = (values: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(values)) data.append(key, value);
    return data;
  };
  const posted = { subEventId: S1, playerId: A, answerIds: 'size0001 agree001 phone001', answerYesNo: 'agree001', 'answer.size0001': 'M', 'answer.agree001': 'on', 'answer.phone001': '', 'answer.forged01': 'x' };

  it('builds answers only for the ids the form listed; yes/no is a boolean, an empty answer is left out', () => {
    const raw = registrationRaw(form(posted), 'vi');
    expect(raw.answers).toEqual({ size0001: 'M', agree001: true });
    expect(createRegistrationBody.safeParse(raw).success).toBe(true);
  });

  it('turns the CRLF line breaks of a posted paragraph into LF, so a long one keeps its length', () => {
    const lines = Array.from({ length: 10 }, () => 'x'.repeat(99));
    const raw = registrationRaw(form({ ...posted, answerIds: 'note0001', answerYesNo: '', 'answer.note0001': lines.join('\r\n') }), 'vi');
    expect(raw.answers).toEqual({ note0001: lines.join('\n') });
    expect(answerError(q('note0001', 'PARAGRAPH'), lines.join('\r\n'))).toBeUndefined();
    expect(createRegistrationBody.safeParse(raw).success).toBe(true);
  });

  it('an unticked yes/no is false; no listed ids means no answers key; malformed ids are dropped', () => {
    const { 'answer.agree001': _ticked, ...unticked } = posted;
    expect(registrationRaw(form(unticked), 'vi').answers).toMatchObject({ agree001: false });
    expect('answers' in registrationRaw(form({ subEventId: S1, playerId: A, 'answer.size0001': 'M' }), 'vi')).toBe(false);
    expect(registrationRaw(form({ ...posted, answerIds: 'size0001 ../../x __proto__', 'answer.__proto__': 'x' }), 'vi').answers).toEqual({ size0001: 'M' });
  });
});

describe('answer errors of an API 422', () => {
  it('reads only known codes under answers.<id>', () => {
    const body = { error: { fields: { 'answers.size0001': 'required', 'answers.phone001': 'invalid', 'answers.text0001': 'weird', 'partner.fullName': 'x' } } };
    expect(answerErrorsOf(body)).toEqual({ size0001: 'required', phone001: 'invalid' });
    expect(answerErrorsOf({ error: { fields: ['answers.size0001'] } })).toEqual({});
    expect(answerErrorsOf(null)).toEqual({});
  });
});
