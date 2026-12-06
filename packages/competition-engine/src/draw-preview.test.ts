import { describe, expect, it } from 'vitest';
import { previewDraw, resolveGroupCount } from './draw-preview.js';
import { DrawParamsError } from './types.js';

describe('previewDraw MAIN', () => {
  it('51 entries -> bracket 64, 13 BYEs, 16 seeds from a 0.25 ratio', () => {
    expect(previewDraw({ kind: 'MAIN', entryCount: 51, seedRatio: 0.25 })).toMatchObject({ size: 64, byeCount: 13, seedCount: 16, qualifierSlots: 0 });
  });

  it('counts qualifier slots and honours an explicit seed count, capped by size and entries', () => {
    expect(previewDraw({ kind: 'MAIN', entryCount: 26, qualifierCount: 6, seedCount: 8 })).toMatchObject({ size: 32, byeCount: 0, seedCount: 8, qualifierSlots: 6 });
    expect(previewDraw({ kind: 'MAIN', entryCount: 8, seedCount: 99 }).seedCount).toBe(4);
    expect(previewDraw({ kind: 'MAIN', entryCount: 3, seedCount: 99 }).seedCount).toBe(2);
    expect(previewDraw({ kind: 'MAIN', entryCount: 8 }).seedCount).toBe(0);
  });
});

describe('previewDraw QUALIFYING', () => {
  it('40 entries in 6 sections -> six brackets of 8', () => {
    const preview = previewDraw({ kind: 'QUALIFYING', entryCount: 40, qualifierCount: 6 });
    expect(preview).toMatchObject({ size: null, qualifierSlots: 6, seedCount: 6, byeCount: 8 });
    expect(preview.sectionSizes).toEqual([8, 8, 8, 8, 8, 8]);
  });

  it('needs at least one section', () => {
    expect(() => previewDraw({ kind: 'QUALIFYING', entryCount: 10 })).toThrow(DrawParamsError);
  });
});

describe('previewDraw GROUP', () => {
  it('refuses a largest group above 20 entries and derives 3 groups from groupSize 20', () => {
    expect(() => previewDraw({ kind: 'GROUP', entryCount: 45, groupCount: 2, advancePerGroup: 2 })).toThrow(DrawParamsError);
    expect(previewDraw({ kind: 'GROUP', entryCount: 40, groupCount: 2, advancePerGroup: 2 })).toMatchObject({ groupCount: 2 });
    expect(previewDraw({ kind: 'GROUP', entryCount: 60, groupSize: 20, advancePerGroup: 2 })).toMatchObject({ groupCount: 3 });
  });

  it('derives the group count from the group size and sizes the follow-up knockout', () => {
    expect(previewDraw({ kind: 'GROUP', entryCount: 16, groupSize: 4, advancePerGroup: 2 })).toMatchObject({ groupCount: 4, size: 8, byeCount: 0, seedCount: 4 });
    expect(previewDraw({ kind: 'GROUP', entryCount: 18, groupSize: 4 })).toMatchObject({ groupCount: 5, size: 16, byeCount: 6 });
  });

  it('accepts an explicit group count and advance of 1', () => {
    expect(previewDraw({ kind: 'GROUP', entryCount: 12, groupCount: 3, advancePerGroup: 1 })).toMatchObject({ groupCount: 3, size: 4, byeCount: 1 });
  });

  it('sizes 3 and 4 advancing places and reserved best-placed slots', () => {
    expect(previewDraw({ kind: 'GROUP', entryCount: 20, groupCount: 5, advancePerGroup: 3 })).toMatchObject({ groupCount: 5, size: 16, byeCount: 1 });
    expect(previewDraw({ kind: 'GROUP', entryCount: 16, groupCount: 4, advancePerGroup: 3 })).toMatchObject({ size: 16, byeCount: 4 });
    expect(previewDraw({ kind: 'GROUP', entryCount: 25, groupCount: 5, advancePerGroup: 4 })).toMatchObject({ size: 32, byeCount: 12 });
    expect(previewDraw({ kind: 'GROUP', entryCount: 16, groupSize: 4, advancePerGroup: 2, bestPlacedCount: 2 })).toMatchObject({ groupCount: 4, size: 16, byeCount: 6 });
  });

  it('refuses advance places that need the whole group, and too many best-placed slots', () => {
    expect(() => previewDraw({ kind: 'GROUP', entryCount: 9, groupCount: 3, advancePerGroup: 3 })).toThrow(DrawParamsError);
    expect(() => previewDraw({ kind: 'GROUP', entryCount: 16, groupCount: 4, advancePerGroup: 4 })).toThrow(DrawParamsError);
    expect(() => previewDraw({ kind: 'GROUP', entryCount: 16, groupCount: 4, advancePerGroup: 2, bestPlacedCount: 4 })).toThrow(DrawParamsError);
    expect(() => previewDraw({ kind: 'GROUP', entryCount: 16, groupCount: 4, advancePerGroup: 2, bestPlacedCount: -1 })).toThrow(DrawParamsError);
  });

  it('resolveGroupCount matches the count previewDraw uses', () => {
    expect(resolveGroupCount(18, undefined, 4)).toBe(5);
    expect(resolveGroupCount(10)).toBe(4);
    expect(resolveGroupCount(12, 3, 4)).toBe(3);
  });

  it('rejects unsupported advance counts, tiny groups and bad entry counts', () => {
    expect(() => previewDraw({ kind: 'GROUP', entryCount: 12, groupSize: 4, advancePerGroup: 5 })).toThrow(DrawParamsError);
    expect(() => previewDraw({ kind: 'GROUP', entryCount: 8, groupCount: 4 })).toThrow(DrawParamsError);
    expect(() => previewDraw({ kind: 'GROUP', entryCount: 8, groupCount: 0 })).toThrow(DrawParamsError);
    expect(() => previewDraw({ kind: 'MAIN', entryCount: -1 })).toThrow(DrawParamsError);
  });
});

describe('previewDraw GROUP unitCollisionFloor', () => {
  it('7 entries of one unit in 6 groups -> floor 1; absent without unitIds', () => {
    const unitIds = ['a', 'a', 'a', 'a', 'a', 'a', 'a', ...Array.from({ length: 11 }, () => null)];
    expect(previewDraw({ kind: 'GROUP', entryCount: 18, groupCount: 6, advancePerGroup: 1, unitIds }).unitCollisionFloor).toBe(1);
    expect(previewDraw({ kind: 'GROUP', entryCount: 18, groupCount: 6, advancePerGroup: 1 }).unitCollisionFloor).toBeUndefined();
    expect(previewDraw({ kind: 'MAIN', entryCount: 18, unitIds }).unitCollisionFloor).toBeUndefined();
  });
});
