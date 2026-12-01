import type { RegistrationQuestion } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { validateAnswers } from './registration-answers.js';

const q = (id: string, over: Partial<RegistrationQuestion>): RegistrationQuestion => ({ id, label: `Label ${id}`, type: 'TEXT', required: false, ...over });
const phone = [q('aaaaaaa5', { type: 'PHONE' })];
const text = [q('aaaaaaa1', { type: 'TEXT' })];

describe('validateAnswers normalisation', () => {
  it.each([
    ['+84 24 3824 5678', '+842438245678'],
    ['+84 91 234 56 78', '+84912345678'],
    ['  0912 345 678  ', '0912345678'],
    ['0912.345.678', '0912345678'],
  ])('accepts the phone %s', (raw, stored) => {
    expect(validateAnswers(phone, { aaaaaaa5: raw })).toEqual({ answers: [expect.objectContaining({ value: stored })], errors: {} });
  });

  it('refuses a phone whose normalised form is too long or malformed', () => {
    expect(validateAnswers(phone, { aaaaaaa5: '+84 91 234 56 78 99 99' }).errors).toEqual({ 'answers.aaaaaaa5': 'too_long' });
    expect(validateAnswers(phone, { aaaaaaa5: '0912 345 67a' }).errors).toEqual({ 'answers.aaaaaaa5': 'invalid' });
  });

  it('stores text as NFC and counts length after composing, so decomposed Vietnamese is not penalised', () => {
    const nfd = 'Việt Nam'.normalize('NFD');
    expect(nfd.length).toBeGreaterThan('Việt Nam'.length);
    expect(validateAnswers(text, { aaaaaaa1: nfd }).answers[0]?.value).toBe('Việt Nam'.normalize('NFC'));
    expect(validateAnswers(text, { aaaaaaa1: 'ệ'.repeat(200).normalize('NFD') }).errors).toEqual({});
    expect(validateAnswers(text, { aaaaaaa1: 'ệ'.repeat(201).normalize('NFD') }).errors).toEqual({ 'answers.aaaaaaa1': 'too_long' });
  });

  it('refuses lone surrogates and noncharacters in answers', () => {
    expect(validateAnswers(text, { aaaaaaa1: 'a\uD800b' }).errors).toEqual({ 'answers.aaaaaaa1': 'invalid' });
    expect(validateAnswers(text, { aaaaaaa1: 'a\ufffeb' }).errors).toEqual({ 'answers.aaaaaaa1': 'invalid' });
  });

  it('snapshots labelEn only when the question has one', () => {
    const both = [q('aaaaaaa1', { labelEn: 'Shirt size' }), q('aaaaaaa2', { labelEn: null })];
    const { answers } = validateAnswers(both, { aaaaaaa1: 'M', aaaaaaa2: 'x' });
    expect(answers[0]).toMatchObject({ label: 'Label aaaaaaa1', labelEn: 'Shirt size' });
    expect(answers[1]).not.toHaveProperty('labelEn');
  });
});
