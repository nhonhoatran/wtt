import type { RegistrationQuestion } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { validateAnswers } from './registration-answers.js';

const q = (id: string, over: Partial<RegistrationQuestion>): RegistrationQuestion => ({ id, label: `Label ${id}`, type: 'TEXT', required: false, ...over });
const QUESTIONS: RegistrationQuestion[] = [
  q('aaaaaaa1', { type: 'TEXT', required: true, label: 'Size áo' }),
  q('aaaaaaa2', { type: 'PARAGRAPH' }),
  q('aaaaaaa3', { type: 'CHOICE', options: ['S', 'M', 'L'] }),
  q('aaaaaaa4', { type: 'YES_NO', required: true, label: 'Đồng ý' }),
  q('aaaaaaa5', { type: 'PHONE' }),
];
const valid = { aaaaaaa1: 'XL', aaaaaaa4: true };

describe('validateAnswers', () => {
  it('builds a snapshot with labels, in question order, dropping unknown ids', () => {
    const { answers, errors } = validateAnswers(QUESTIONS, { ...valid, aaaaaaa3: 'M', aaaaaaa5: '0912 345.678', unknown1: 'x' });
    expect(errors).toEqual({});
    expect(answers).toEqual([
      { questionId: 'aaaaaaa1', label: 'Size áo', type: 'TEXT', value: 'XL' },
      { questionId: 'aaaaaaa3', label: 'Label aaaaaaa3', type: 'CHOICE', value: 'M' },
      { questionId: 'aaaaaaa4', label: 'Đồng ý', type: 'YES_NO', value: true },
      { questionId: 'aaaaaaa5', label: 'Label aaaaaaa5', type: 'PHONE', value: '0912345678' },
    ]);
  });

  it('flags a missing required text and an unticked required YES_NO', () => {
    expect(validateAnswers(QUESTIONS, {}).errors).toEqual({ 'answers.aaaaaaa1': 'required', 'answers.aaaaaaa4': 'required' });
    expect(validateAnswers(QUESTIONS, { aaaaaaa1: '   ', aaaaaaa4: false }).errors).toEqual({ 'answers.aaaaaaa1': 'required', 'answers.aaaaaaa4': 'required' });
  });

  it('records an optional unticked YES_NO as false and skips blank optional text', () => {
    const { answers } = validateAnswers([q('aaaaaaa6', { type: 'YES_NO' }), q('aaaaaaa7', {})], { aaaaaaa7: '' });
    expect(answers).toEqual([{ questionId: 'aaaaaaa6', label: 'Label aaaaaaa6', type: 'YES_NO', value: false }]);
  });

  it('refuses over-long text, an option outside the list, a bad phone and a wrong value type', () => {
    expect(validateAnswers(QUESTIONS, { ...valid, aaaaaaa1: 'x'.repeat(201) }).errors).toEqual({ 'answers.aaaaaaa1': 'too_long' });
    expect(validateAnswers(QUESTIONS, { ...valid, aaaaaaa3: 'XXL' }).errors).toEqual({ 'answers.aaaaaaa3': 'invalid' });
    expect(validateAnswers(QUESTIONS, { ...valid, aaaaaaa5: '12345' }).errors).toEqual({ 'answers.aaaaaaa5': 'invalid' });
    expect(validateAnswers(QUESTIONS, { ...valid, aaaaaaa1: true }).errors).toEqual({ 'answers.aaaaaaa1': 'invalid' });
    expect(validateAnswers(QUESTIONS, { ...valid, aaaaaaa4: 'yes' }).errors).toEqual({ 'answers.aaaaaaa4': 'invalid' });
  });

  it('allows line breaks in a paragraph only, and refuses control and bidi characters everywhere', () => {
    expect(validateAnswers(QUESTIONS, { ...valid, aaaaaaa2: 'a\r\nb\tc' }).answers.find((a) => a.questionId === 'aaaaaaa2')?.value).toBe('a\nb\tc');
    expect(validateAnswers(QUESTIONS, { ...valid, aaaaaaa1: 'a\nb' }).errors).toEqual({ 'answers.aaaaaaa1': 'invalid' });
    expect(validateAnswers(QUESTIONS, { ...valid, aaaaaaa1: 'a\u0000b' }).errors).toEqual({ 'answers.aaaaaaa1': 'invalid' });
    expect(validateAnswers(QUESTIONS, { ...valid, aaaaaaa2: 'a\u202eb' }).errors).toEqual({ 'answers.aaaaaaa2': 'invalid' });
  });

  it('ignores prototype keys and answers to an event with no questions', () => {
    expect(validateAnswers([], { aaaaaaa1: 'x' })).toEqual({ answers: [], errors: {} });
    const hostile = JSON.parse('{"__proto__":"x","constructor":"y","aaaaaaa1":"ok","aaaaaaa4":true}') as Record<string, string | boolean>;
    expect(validateAnswers(QUESTIONS, hostile).errors).toEqual({});
  });
});
