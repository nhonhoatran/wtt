import { describe, expect, it } from 'vitest';
import { toPublicSource } from './public-bracket.serializer.js';

describe('toPublicSource', () => {
  it('copies the known placeholder shapes and nothing else', () => {
    expect(toPublicSource({ type: 'WINNER_OF', matchNo: 12, secret: 'x' })).toEqual({ type: 'WINNER_OF', matchNo: 12 });
    expect(toPublicSource({ type: 'QUALIFIER', index: 3, entryId: 'e' })).toEqual({ type: 'QUALIFIER', index: 3 });
    expect(toPublicSource({ type: 'GROUP_PLACE', group: 'A', place: 1, groupId: 'g' })).toEqual({ type: 'GROUP_PLACE', group: 'A', place: 1 });
  });

  it('copies loser and best-placed sources', () => {
    expect(toPublicSource({ type: 'LOSER_OF', matchNo: 7, secret: 'x' })).toEqual({ type: 'LOSER_OF', matchNo: 7 });
    expect(toPublicSource({ type: 'BEST_PLACED', place: 3, index: 2, entryId: 'e' })).toEqual({ type: 'BEST_PLACED', place: 3, index: 2 });
  });

  it('drops malformed loser and best-placed sources', () => {
    for (const raw of [{ type: 'LOSER_OF', matchNo: '3' }, { type: 'LOSER_OF' }, { type: 'BEST_PLACED', place: 3 }, { type: 'BEST_PLACED', place: 3, index: 1.5 }]) {
      expect(toPublicSource(raw)).toBeNull();
    }
  });

  it('drops unknown or malformed values', () => {
    for (const raw of [null, 'WINNER_OF', [1], {}, { type: 'ENTRY', entryId: 'e' }, { type: 'WINNER_OF', matchNo: '12' }, { type: 'GROUP_PLACE', group: 1, place: 1 }, { type: 'QUALIFIER', index: 1.5 }]) {
      expect(toPublicSource(raw)).toBeNull();
    }
  });
});
