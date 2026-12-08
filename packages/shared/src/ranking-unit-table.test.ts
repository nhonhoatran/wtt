import { describe, expect, it } from 'vitest';
import { UNIT_AGGREGATION_LABELS, UNIT_AGGREGATIONS, UNIT_TOP_N_MAX, UNIT_TOP_N_MIN } from './ranking-unit-table.js';

describe('ranking unit table constants', () => {
  it('has a label per aggregation', () => {
    expect(Object.keys(UNIT_AGGREGATION_LABELS)).toEqual([...UNIT_AGGREGATIONS]);
  });

  it('bounds N like the database check', () => {
    expect([UNIT_TOP_N_MIN, UNIT_TOP_N_MAX]).toEqual([1, 50]);
  });
});
