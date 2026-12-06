import { describe, expect, it } from 'vitest';
import { unitWarnings } from './draw-unit-outlook.js';

describe('unitWarnings', () => {
  it('collisions equal to the floor are unavoidable (RELAXED)', () => {
    expect(unitWarnings(true, 1, 1)).toEqual(['UNIT_SEPARATION_RELAXED']);
  });
  it('collisions above the floor are INCOMPLETE', () => {
    expect(unitWarnings(true, 1, 0)).toEqual(['UNIT_SEPARATION_INCOMPLETE']);
    expect(unitWarnings(true, 3, 1)).toEqual(['UNIT_SEPARATION_INCOMPLETE']);
  });
  it('no collisions, separation off or unknown counts give no warning', () => {
    expect(unitWarnings(true, 0, 0)).toEqual([]);
    expect(unitWarnings(false, 2, 0)).toEqual([]);
    expect(unitWarnings(true, undefined, undefined)).toEqual([]);
  });
});
