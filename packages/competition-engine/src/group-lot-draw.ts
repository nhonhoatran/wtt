import { createRng } from './seeded-random.js';

/** Orders a block of tied entries by a seeded shuffle; the input order is irrelevant, the same key always gives the same order. */
export function drawLots(block: readonly string[], key: string): string[] {
  return createRng(key).shuffle([...block].sort());
}
