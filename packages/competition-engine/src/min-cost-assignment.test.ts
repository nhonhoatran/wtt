import { describe, expect, it } from 'vitest';
import { minCostAssignment } from './min-cost-assignment.js';
import { createRng } from './seeded-random.js';

const total = (cost: number[][], assignment: number[]) => assignment.reduce((sum, col, row) => sum + (cost[row] as number[])[col]!, 0);
const permutations = (n: number): number[][] =>
  n === 0 ? [[]] : permutations(n - 1).flatMap((p) => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)]));

describe('minCostAssignment', () => {
  it('handles the empty matrix and rejects a non-square one', () => {
    expect(minCostAssignment([])).toEqual([]);
    expect(() => minCostAssignment([[1, 2]])).toThrow();
  });
  it('matches brute force on random matrices of size 1..6', () => {
    const rng = createRng('hungarian');
    for (let n = 1; n <= 6; n++) {
      for (let round = 0; round < 25; round++) {
        const cost = Array.from({ length: n }, () => Array.from({ length: n }, () => rng.int(20)));
        const result = minCostAssignment(cost);
        expect(new Set(result).size).toBe(n);
        expect(total(cost, result)).toBe(Math.min(...permutations(n).map((p) => total(cost, p))));
      }
    }
  });
  it('is deterministic and fast on 60 x 60', () => {
    const rng = createRng('big');
    const cost = Array.from({ length: 60 }, () => Array.from({ length: 60 }, () => rng.int(1000)));
    expect(minCostAssignment(cost)).toEqual(minCostAssignment(cost));
  });
});
