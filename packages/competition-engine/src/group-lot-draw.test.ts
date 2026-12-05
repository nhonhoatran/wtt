import { describe, expect, it } from 'vitest';
import { drawLots } from './group-lot-draw.js';

describe('drawLots', () => {
  const block = ['e1', 'e2', 'e3', 'e4', 'e5'];

  it('returns the same order for the same key', () => {
    expect(drawLots(block, 'seed:lot:A:1')).toEqual(drawLots(block, 'seed:lot:A:1'));
  });

  it('ignores the input order', () => {
    expect(drawLots([...block].reverse(), 'seed:lot:A:1')).toEqual(drawLots(block, 'seed:lot:A:1'));
  });

  it('is a permutation of the block', () => {
    expect([...drawLots(block, 'k')].sort()).toEqual(block);
  });

  it('does not mutate the input', () => {
    const copy = [...block].reverse();
    drawLots(copy, 'k');
    expect(copy).toEqual([...block].reverse());
  });

  it('gives a different order for some key in a sweep', () => {
    const base = drawLots(block, 'sweep:0').join();
    const differs = Array.from({ length: 20 }, (_, i) => drawLots(block, `sweep:${i + 1}`).join()).some((o) => o !== base);
    expect(differs).toBe(true);
  });
});
