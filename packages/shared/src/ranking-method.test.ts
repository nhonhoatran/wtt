import { describe, expect, it } from 'vitest';
import {
  ELO_INITIAL_DEFAULT, ELO_INITIAL_MAX, ELO_INITIAL_MIN, ELO_K_DEFAULT, ELO_K_MAX, ELO_K_MIN,
  isRankingMethod, RANKING_METHOD_LABELS, RANKING_METHODS,
} from './ranking-method.js';

describe('ranking method constants', () => {
  it('labels every method and defaults sit inside their bounds', () => {
    expect(Object.keys(RANKING_METHOD_LABELS).sort()).toEqual([...RANKING_METHODS].sort());
    expect(ELO_K_DEFAULT).toBeGreaterThanOrEqual(ELO_K_MIN);
    expect(ELO_K_DEFAULT).toBeLessThanOrEqual(ELO_K_MAX);
    expect(ELO_INITIAL_DEFAULT).toBeGreaterThanOrEqual(ELO_INITIAL_MIN);
    expect(ELO_INITIAL_DEFAULT).toBeLessThanOrEqual(ELO_INITIAL_MAX);
  });
  it('guards unknown values', () => {
    expect(isRankingMethod('ELO')).toBe(true);
    expect(isRankingMethod('elo')).toBe(false);
    expect(isRankingMethod(null)).toBe(false);
  });
});
