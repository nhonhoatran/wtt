import { describe, expect, it } from 'vitest';
import { DrawParamsError } from '@kamito/competition-engine';
import { assertGroupFormat, assertThirdPlaceFits, placementFailureToHttp } from './draw-format-rules.js';

const refusal = (fn: () => void) => {
  try {
    fn();
  } catch (error) {
    return (error as { getResponse: () => { code: string; message: string } }).getResponse();
  }
  return null;
};

describe('assertGroupFormat', () => {
  it('refuses advance >= the smallest group, in Vietnamese', () => {
    const got = refusal(() => assertGroupFormat({ entryCount: 15, groupCount: 5, advancePerGroup: 3, bestPlacedCount: 0 }));
    expect(got).toEqual({ code: 'ADVANCE_TOO_LARGE', message: 'Số người đi tiếp mỗi bảng phải ít hơn số VĐV của bảng nhỏ nhất.' });
  });

  it('accepts advance = smallest group - 1', () => {
    expect(refusal(() => assertGroupFormat({ entryCount: 20, groupCount: 5, advancePerGroup: 3, bestPlacedCount: 0 }))).toBeNull();
  });

  it('refuses best-placed >= groups, naming the place', () => {
    expect(refusal(() => assertGroupFormat({ entryCount: 20, groupCount: 5, advancePerGroup: 1, bestPlacedCount: 5 }))).toEqual({
      code: 'BEST_PLACED_TOO_MANY',
      message: 'Số suất nhì bảng tốt nhất phải ít hơn số bảng.',
    });
    expect(refusal(() => assertGroupFormat({ entryCount: 20, groupCount: 5, advancePerGroup: 2, bestPlacedCount: 6 }))?.message).toBe(
      'Số suất hạng 3 tốt nhất phải ít hơn số bảng.',
    );
  });

  it('accepts best-placed = groups - 1', () => {
    expect(refusal(() => assertGroupFormat({ entryCount: 20, groupCount: 5, advancePerGroup: 2, bestPlacedCount: 4 }))).toBeNull();
  });

  it('derives the group count from the group size when none is given', () => {
    // 12 entries, size 4 -> 3 groups of 4; advance 4 is too many
    expect(refusal(() => assertGroupFormat({ entryCount: 12, groupSize: 4, advancePerGroup: 4, bestPlacedCount: 0 }))?.code).toBe('ADVANCE_TOO_LARGE');
  });

  it('refuses a largest group above 20 in Vietnamese, also from an explicit group count', () => {
    const got = refusal(() => assertGroupFormat({ entryCount: 45, groupCount: 2, advancePerGroup: 2, bestPlacedCount: 0 }));
    expect(got).toEqual({ code: 'GROUP_TOO_LARGE', message: 'Mỗi bảng tối đa 20 VĐV. Tăng số bảng hoặc giảm số VĐV mỗi bảng.' });
    expect(refusal(() => assertGroupFormat({ entryCount: 40, groupCount: 2, advancePerGroup: 2, bestPlacedCount: 0 }))).toBeNull();
  });

  it('leaves groups below the minimum size to the engine', () => {
    expect(refusal(() => assertGroupFormat({ entryCount: 4, groupCount: 2, advancePerGroup: 2, bestPlacedCount: 0 }))).toBeNull();
  });
});

describe('assertThirdPlaceFits', () => {
  const message =
    'Nhánh cần đủ 4 VĐV ở bán kết mới có trận tranh hạng Ba. Tắt “Có trận tranh hạng Ba” trong cài đặt nội dung.';

  it('refuses sizes below 4 and a 4-bracket with a BYE', () => {
    for (const [size, byes] of [[2, 0], [null, 0], [4, 1]] as const) {
      expect(refusal(() => assertThirdPlaceFits(size, byes))).toEqual({ code: 'THIRD_PLACE_TOO_SMALL', message });
    }
  });

  it('accepts a full 4-bracket and anything larger', () => {
    expect(refusal(() => assertThirdPlaceFits(4, 0))).toBeNull();
    expect(refusal(() => assertThirdPlaceFits(8, 3))).toBeNull();
  });
});

describe('placementFailureToHttp', () => {
  it('maps CANNOT_PLACE to a Vietnamese refusal naming the groups', () => {
    const error = new DrawParamsError('CANNOT_PLACE', 'No valid knockout layout: no free slot for group A, C (3 places, 0 best-placed slots)', { groups: ['A', 'C'] });
    const mapped = placementFailureToHttp(error) as { getResponse: () => { code: string; message: string } };
    const body = mapped.getResponse();
    expect(body.code).toBe('CANNOT_PLACE_GROUPS');
    expect(body.message).toContain('bảng A, C');
    expect(body.message).toContain('bốc thăm lại');
  });

  it('passes other errors through untouched', () => {
    const other = new DrawParamsError('INVALID_PARAMS', 'x');
    expect(placementFailureToHttp(other)).toBe(other);
  });
});

describe('placementFailureToHttp typed details', () => {
  it('reads groups from the typed details, not from the English text, and exposes them', () => {
    const error = new DrawParamsError('CANNOT_PLACE', 'unrelated wording', { groups: ['B', 'D'], advancePerGroup: 2, bestPlacedCount: 1 });
    const body = (placementFailureToHttp(error) as { getResponse: () => { message: string; groups?: string[] } }).getResponse();
    expect(body.message).toContain('bảng B, D');
    expect(body.groups).toEqual(['B', 'D']);
  });

  it('names no group when the engine found none', () => {
    const error = new DrawParamsError('CANNOT_PLACE', 'No valid knockout layout: no free slot for the best-placed slots (2 places, 1 best-placed slots)');
    const body = (placementFailureToHttp(error) as { getResponse: () => { message: string; groups?: string[] } }).getResponse();
    expect(body.message).not.toContain('(bảng');
    expect(body.groups).toBeUndefined();
  });
});
