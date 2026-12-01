import { describe, expect, it } from 'vitest';
import { createRegistrationBody } from './public-account-contract.js';
import { ANSWER_ERROR_CODES, toAnswers, toQuestions } from './registration-questions.js';

const stored = { id: 'abcd1234', label: 'Size', labelEn: null, type: 'TEXT', required: true };

describe('toQuestions', () => {
  it('keeps every valid stored item and reports how many were dropped', () => {
    const drops: number[] = [];
    const out = toQuestions([stored, { ...stored, id: 'efgh5678', type: 'BOGUS' }, { ...stored, id: undefined }, 'x', { ...stored, id: 'ijkl9012', label: 'Ok' }], (n) => drops.push(n));
    expect(out.map((q) => q.id)).toEqual(['abcd1234', 'ijkl9012']);
    expect(drops).toEqual([3]);
  });

  it('drops a repeated id and anything that is not an array, without reporting a clean list', () => {
    const drops: number[] = [];
    expect(toQuestions([stored, { ...stored, label: 'Dup' }], (n) => drops.push(n))).toHaveLength(1);
    expect(toQuestions({ not: 'array' }, (n) => drops.push(n))).toEqual([]);
    expect(toQuestions([stored], (n) => drops.push(n))).toHaveLength(1);
    expect(drops).toEqual([1, 1]);
  });
});

describe('toAnswers', () => {
  it('keeps well-formed stored items (with labelEn when present) and ignores anything else', () => {
    const good = { questionId: 'aaaaaaa1', label: 'L', type: 'TEXT', value: 'v' };
    expect(toAnswers([good, { questionId: 1 }, null, 'x', { ...good, type: 'BOGUS' }, { ...good, value: 5 }, { ...good, labelEn: 'E' }, { ...good, labelEn: 5 }])).toEqual([good, { ...good, labelEn: 'E' }, good]);
    expect(toAnswers(null)).toEqual([]);
    expect(toAnswers({ a: 1 })).toEqual([]);
  });
});

describe('answers body errors', () => {
  const base = { subEventId: '2b1c3f0e-1d57-4b7c-9d36-0f4b6a5c8e11', playerIds: ['2b1c3f0e-1d57-4b7c-9d36-0f4b6a5c8e12'], locale: 'vi' };
  const messages = (answers: unknown) => {
    const parsed = createRegistrationBody.safeParse({ ...base, answers });
    return parsed.success ? [] : parsed.error.issues.filter((i) => i.path[0] === 'answers').map((i) => i.message);
  };

  it.each([
    ['a wrong value type', { abcd1234: 5 }],
    ['a too long value', { abcd1234: 'x'.repeat(1001) }],
    ['too many answers', Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, 'x']))],
    ['a long key', { ['k'.repeat(40)]: 'x' }],
    ['a non-object', 'text'],
    ['an array', ['x']],
  ])('%s reports only answer error codes', (_label, answers) => {
    const found = messages(answers);
    expect(found.length).toBeGreaterThan(0);
    for (const message of found) expect(ANSWER_ERROR_CODES).toContain(message);
  });
});
