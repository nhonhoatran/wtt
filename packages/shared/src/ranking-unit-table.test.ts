import { describe, expect, it } from 'vitest';
import { describeUnitRuleOptions, UNIT_AGGREGATION_LABELS, UNIT_AGGREGATIONS, UNIT_PAIR_COUNTING_LABELS, UNIT_PAIR_COUNTINGS, UNIT_TOP_N_MAX, UNIT_TOP_N_MIN, UNIT_TOP_N_SUGGESTED } from './ranking-unit-table.js';

describe('ranking unit table constants', () => {
  it('has a label per aggregation', () => {
    expect(Object.keys(UNIT_AGGREGATION_LABELS)).toEqual([...UNIT_AGGREGATIONS]);
  });

  it('bounds N like the database check', () => {
    expect([UNIT_TOP_N_MIN, UNIT_TOP_N_MAX]).toEqual([1, 50]);
  });
});

describe('unit rule options', () => {
  const defaults = { pairCounting: 'PER_PLAYER', kind: null, kindFallback: false, includeHidden: true } as const;

  it('labels every pair counting mode', () => {
    expect(Object.keys(UNIT_PAIR_COUNTING_LABELS)).toEqual([...UNIT_PAIR_COUNTINGS]);
    expect(UNIT_TOP_N_SUGGESTED).toBeGreaterThanOrEqual(UNIT_TOP_N_MIN);
    expect(UNIT_TOP_N_SUGGESTED).toBeLessThanOrEqual(UNIT_TOP_N_MAX);
  });

  it('says nothing for the defaults', () => {
    expect(describeUnitRuleOptions(defaults)).toEqual([]);
  });

  it('describes each non-default option; the kind fallback needs a kind filter', () => {
    expect(describeUnitRuleOptions({ ...defaults, pairCounting: 'ONCE_PER_UNIT' })).toHaveLength(1);
    expect(describeUnitRuleOptions({ ...defaults, kindFallback: true })).toEqual([]);
    expect(describeUnitRuleOptions({ ...defaults, kind: 'CLUB', kindFallback: true })).toHaveLength(1);
    expect(describeUnitRuleOptions({ ...defaults, includeHidden: false })).toHaveLength(1);
    expect(describeUnitRuleOptions({ pairCounting: 'ONCE_PER_UNIT', kind: 'CLUB', kindFallback: true, includeHidden: false })).toHaveLength(3);
  });
});
