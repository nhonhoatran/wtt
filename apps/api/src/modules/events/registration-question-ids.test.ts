import { describe, expect, it } from 'vitest';
import { assignQuestionIds } from './registration-question-ids.js';

const text = { label: 'Q', type: 'TEXT', required: false } as const;

describe('assignQuestionIds', () => {
  it('keeps ids that were issued for this event, assigns unique 8-char ids to the rest and fills a null labelEn', () => {
    const out = assignQuestionIds([{ id: 'abcd1234', label: 'A', type: 'TEXT', required: true }, { ...text, label: 'B' }, { ...text, label: 'C' }], new Set(['abcd1234']));
    expect(out[0]).toEqual({ id: 'abcd1234', label: 'A', labelEn: null, type: 'TEXT', required: true });
    const ids = out.map((question) => question.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids.every((id) => /^[a-z0-9]{8}$/.test(id))).toBe(true);
  });

  it('replaces an id that was never issued for this event, so a client cannot pick or collide with ids', () => {
    const out = assignQuestionIds([{ ...text, id: 'neverish', label: 'A' }, { ...text, id: 'abcd1234', label: 'B' }], new Set(['abcd1234']));
    expect(out[0]!.id).not.toBe('neverish');
    expect(out[1]!.id).toBe('abcd1234');
    expect(new Set(out.map((question) => question.id)).size).toBe(2);
  });

  it('issues fresh ids for everything when none were issued yet (create)', () => {
    const out = assignQuestionIds([{ ...text, id: 'abcd1234' }], new Set());
    expect(out[0]!.id).not.toBe('abcd1234');
  });

  it('keeps options and drops an empty labelEn', () => {
    const [choice] = assignQuestionIds([{ label: 'Size', labelEn: '', type: 'CHOICE', required: true, options: ['S', 'M'] }], new Set());
    expect(choice).toMatchObject({ labelEn: null, options: ['S', 'M'] });
  });
});
