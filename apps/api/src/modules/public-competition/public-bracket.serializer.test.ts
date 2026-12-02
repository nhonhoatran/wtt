import { describe, expect, it } from 'vitest';
import { toPublicBracket, toPublicSource } from './public-bracket.serializer.js';

const FORMAT = { id: 'f', name: 'Bo5', bestOf: 5, pointsPerGame: 11, winBy: 2 };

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

describe('toPublicBracket third-place split', () => {
  const subEvent = { code: 'MS', name: null, nameEn: null, discipline: { name: 'Don nam', nameEn: null }, category: null, event: { slug: 'e', name: 'E', nameEn: null, timezone: 'UTC' }, matchFormat: FORMAT, draws: [{ kind: 'MAIN' }] };
  const draw = { kind: 'MAIN', size: 8, publishedAt: null, matchFormat: null };
  // Rows carry no matches: the split depends only on the round code, so the full Prisma include shape is not needed.
  const round = (code: string, number: number, section = 1) => ({ code, number, section, matchFormat: null, matches: [] });
  const bracket = (...rounds: ReturnType<typeof round>[]) => toPublicBracket(subEvent, draw, rounds as unknown as Parameters<typeof toPublicBracket>[2]);

  it('keeps the 3P round out of rounds and exposes it as thirdPlace', () => {
    const [section] = bracket(round('QF', 1), round('SF', 2), round('F', 3), round('3P', 4)).sections;
    expect(section!.rounds.map((r) => r.code)).toEqual(['QF', 'SF', 'F']);
    expect(section!.thirdPlace).toMatchObject({ code: '3P', number: 4 });
  });

  it('returns thirdPlace null and unchanged rounds without a 3P round', () => {
    const [section] = bracket(round('SF', 1), round('F', 2)).sections;
    expect(section).toEqual({ section: 1, rounds: [{ code: 'SF', number: 1, matches: [] }, { code: 'F', number: 2, matches: [] }], thirdPlace: null });
  });

  it('splits per section', () => {
    const { sections } = bracket(round('F', 1, 1), round('3P', 2, 1), round('F', 1, 2));
    expect(sections.map((s) => [s.rounds.length, s.thirdPlace?.code ?? null])).toEqual([[1, '3P'], [1, null]]);
  });
});
