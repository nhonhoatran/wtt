import { describe, expect, it } from 'vitest';
import { clashesWithOthers, dayBefore, planTransfer, stintsOverlap } from './unit-stint-rules.js';

const open = { id: 'a', fromDate: '2024-01-01', toDate: null };
const closed = { id: 'b', fromDate: '2020-01-01', toDate: '2023-12-31' };

describe('unit stint rules', () => {
  it('dayBefore crosses month and year ends', () => {
    expect(dayBefore('2026-03-01')).toBe('2026-02-28');
    expect(dayBefore('2026-01-01')).toBe('2025-12-31');
  });

  it('overlap treats shared boundary days as overlapping and open stints as endless', () => {
    expect(stintsOverlap({ fromDate: '2024-01-01', toDate: null }, { fromDate: '2023-01-01', toDate: '2024-01-01' })).toBe(true);
    expect(stintsOverlap({ fromDate: '2024-01-02', toDate: null }, { fromDate: '2023-01-01', toDate: '2024-01-01' })).toBe(false);
  });

  it('a first stint has nothing to close', () => {
    expect(planTransfer([], '2026-01-01')).toEqual({ ok: true, closeOpenId: null, closeAt: null });
  });

  it('a transfer closes the open stint the day before', () => {
    expect(planTransfer([closed, open], '2026-05-10')).toEqual({ ok: true, closeOpenId: 'a', closeAt: '2026-05-09' });
  });

  it('refuses a transfer on or before the open stint start', () => {
    expect(planTransfer([open], '2024-01-01')).toEqual({ ok: false });
    expect(planTransfer([open], '2023-06-01')).toEqual({ ok: false });
  });

  it('refuses a transfer that starts inside a closed stint', () => {
    expect(planTransfer([closed], '2023-12-31')).toEqual({ ok: false });
    expect(planTransfer([closed], '2024-01-01')).toEqual({ ok: true, closeOpenId: null, closeAt: null });
  });

  it('a correction ignores the stint itself but not the others', () => {
    expect(clashesWithOthers([closed, open], { id: 'a', fromDate: '2023-06-01', toDate: null })).toBe(true);
    expect(clashesWithOthers([closed, open], { id: 'a', fromDate: '2024-02-01', toDate: null })).toBe(false);
    expect(clashesWithOthers([closed, open], { id: 'b', fromDate: '2020-01-01', toDate: null })).toBe(true);
  });
});
