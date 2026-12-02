import { describe, expect, it } from 'vitest';
import { createRegistrationBody } from './public-account-contract.js';
import { REGISTRATION_QUESTIONS_MAX, registrationQuestionSchema, registrationQuestionsSchema, VN_PHONE } from './registration-questions.js';

const text = { label: 'Size áo', type: 'TEXT', required: true } as const;
const many = (count: number) => Array.from({ length: count }, (_, i) => ({ ...text, label: `Câu ${i}` }));

describe('registrationQuestionsSchema', () => {
  it('accepts up to the maximum and refuses one more', () => {
    expect(registrationQuestionsSchema.safeParse(many(REGISTRATION_QUESTIONS_MAX)).success).toBe(true);
    expect(registrationQuestionsSchema.safeParse(many(REGISTRATION_QUESTIONS_MAX + 1)).success).toBe(false);
  });

  it('requires options for CHOICE (2-20, distinct) and refuses them on other types', () => {
    const choice = { label: 'Size', type: 'CHOICE', required: false } as const;
    expect(registrationQuestionSchema.safeParse(choice).success).toBe(false);
    expect(registrationQuestionSchema.safeParse({ ...choice, options: ['S'] }).success).toBe(false);
    expect(registrationQuestionSchema.safeParse({ ...choice, options: ['S', 'S'] }).success).toBe(false);
    expect(registrationQuestionSchema.safeParse({ ...choice, options: ['S', 'M'] }).success).toBe(true);
    expect(registrationQuestionSchema.safeParse({ ...text, options: ['S', 'M'] }).success).toBe(false);
  });

  it('refuses duplicate ids but allows several new questions without ids', () => {
    const a = { ...text, id: 'abcd1234' };
    expect(registrationQuestionsSchema.safeParse([a, { ...a, label: 'Khác' }]).success).toBe(false);
    expect(registrationQuestionsSchema.safeParse([text, { ...text, label: 'Khác' }]).success).toBe(true);
    expect(registrationQuestionSchema.safeParse({ ...text, id: 'ABC' }).success).toBe(false);
  });

  it('refuses control and bidi characters in labels and options', () => {
    expect(registrationQuestionSchema.safeParse({ ...text, label: 'a\u0000b' }).success).toBe(false);
    expect(registrationQuestionSchema.safeParse({ ...text, label: 'a\u202eb' }).success).toBe(false);
    expect(registrationQuestionSchema.safeParse({ ...text, labelEn: 'x\ny' }).success).toBe(false);
    expect(registrationQuestionSchema.safeParse({ label: 'Q', type: 'CHOICE', required: true, options: ['a', 'b\u0007'] }).success).toBe(false);
  });
});

describe('NFC normalisation', () => {
  const nfc = 'Th\u1ebf';
  const nfd = nfc.normalize('NFD');
  it('stores labels and options composed', () => {
    expect(nfd).not.toBe(nfc);
    const parsed = registrationQuestionSchema.safeParse({ label: nfd, labelEn: nfd, type: 'CHOICE', required: false, options: [nfd, 'M'] });
    expect(parsed.success && [parsed.data.label, parsed.data.labelEn, parsed.data.options?.[0]]).toEqual([nfc, nfc, nfc]);
  });

  it('judges duplicate options on the composed form', () => {
    expect(registrationQuestionSchema.safeParse({ label: 'Q', type: 'CHOICE', required: false, options: [nfc, nfd] }).success).toBe(false);
  });
});

describe('VN_PHONE', () => {
  it.each([
    ['0912345678', true],
    ['+84912345678', true],
    ['12345', false],
    ['09123456', false],
  ])('%s', (value, ok) => {
    expect(VN_PHONE.test(value)).toBe(ok);
  });
});

describe('createRegistrationBody answers', () => {
  const base = { subEventId: '2b1c3f0e-1d57-4b7c-9d36-0f4b6a5c8e11', playerIds: ['2b1c3f0e-1d57-4b7c-9d36-0f4b6a5c8e12'], locale: 'vi' };

  it('accepts string and boolean values only', () => {
    expect(createRegistrationBody.safeParse({ ...base, answers: { abcd1234: 'M', efgh5678: true } }).success).toBe(true);
    expect(createRegistrationBody.safeParse({ ...base, answers: { abcd1234: 5 } }).success).toBe(false);
    expect(createRegistrationBody.safeParse({ ...base, answers: { abcd1234: 'x'.repeat(1001) } }).success).toBe(false);
  });

  it('refuses more answers than questions can exist', () => {
    const answers = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, 'x']));
    expect(createRegistrationBody.safeParse({ ...base, answers }).success).toBe(false);
  });
});
