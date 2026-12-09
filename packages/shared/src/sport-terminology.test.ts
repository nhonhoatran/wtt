import { describe, expect, it } from 'vitest';
import { DEFAULT_SPORT, SPORTS, fillSportTerms, resolveSport, fillSportTermsDeep, sportTerms, type SportTerms } from './sport-terminology';

describe('sportTerms', () => {
  it('lists table tennis as the only sport and the default', () => {
    expect(SPORTS).toEqual(['TABLE_TENNIS']);
    expect(DEFAULT_SPORT).toBe('TABLE_TENNIS');
  });

  it('falls back to table tennis for unknown, null or missing sport', () => {
    for (const sport of ['XYZ', null, undefined, '', 'toString']) {
      expect(sportTerms(sport, 'vi')).toBe(sportTerms('TABLE_TENNIS', 'vi'));
    }
  });

  it('has the Vietnamese and English words', () => {
    expect(sportTerms('TABLE_TENNIS', 'vi')).toEqual({ sportName: 'Bóng bàn', Game: 'Ván', game: 'ván', Games: 'Ván', games: 'ván', Court: 'Bàn', court: 'bàn' });
    expect(sportTerms('TABLE_TENNIS', 'en')).toEqual({ sportName: 'Table tennis', Game: 'Game', game: 'game', Games: 'Games', games: 'games', Court: 'Table', court: 'table' });
  });
});

describe('resolveSport', () => {
  it('keeps a known sport and maps anything else to the default', () => {
    expect(resolveSport('TABLE_TENNIS')).toBe('TABLE_TENNIS');
    for (const sport of ['XYZ', null, undefined, '', 'constructor']) expect(resolveSport(sport)).toBe(DEFAULT_SPORT);
  });
});

describe('fillSportTerms', () => {
  const vi = sportTerms(null, 'vi');
  it('fills tokens and leaves {n} and unknown tokens alone', () => {
    expect(fillSportTerms('{@Game} {n}', vi)).toBe('Ván {n}');
    expect(fillSportTerms('{@x} {@Court} {code} {@toString}', vi)).toBe('{@x} Bàn {code} {@toString}');
  });

  it('proves another sport can supply its own words', () => {
    const other: SportTerms = { ...vi, Game: 'Séc' };
    expect(fillSportTerms('{@Game} {n}', other)).toBe('Séc {n}');
  });
});

describe('fillSportTermsDeep', () => {
  it('fills nested objects and arrays without changing the input', () => {
    const source = { a: '{@Game} 1', b: { c: ['{@court}', 7, null] } };
    const copy = JSON.parse(JSON.stringify(source));
    const out = fillSportTermsDeep(source, sportTerms(null, 'en'));
    expect(out).toEqual({ a: 'Game 1', b: { c: ['table', 7, null] } });
    expect(source).toEqual(copy);
  });
});
