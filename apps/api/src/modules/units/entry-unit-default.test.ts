import { describe, expect, it } from 'vitest';
import { defaultEntryUnit } from './entry-unit-default.js';

const players = (...playerUnitIds: (string | null)[]) => defaultEntryUnit({ kind: 'players', playerUnitIds });

describe('defaultEntryUnit', () => {
  it('singles take the current unit, or none', () => {
    expect(players('u1')).toEqual({ unitId: 'u1', ambiguous: false });
    expect(players(null)).toEqual({ unitId: null, ambiguous: false });
  });

  it('a pair from one unit takes it', () => {
    expect(players('u1', 'u1')).toEqual({ unitId: 'u1', ambiguous: false });
  });

  it('a pair with only one known unit takes that one', () => {
    expect(players(null, 'u2')).toEqual({ unitId: 'u2', ambiguous: false });
    expect(players('u2', null)).toEqual({ unitId: 'u2', ambiguous: false });
    expect(players(null, null)).toEqual({ unitId: null, ambiguous: false });
  });

  it('a pair from two different units is ambiguous and gets no unit', () => {
    expect(players('u1', 'u2')).toEqual({ unitId: null, ambiguous: true });
  });

  it('a team takes the unit chosen for the team', () => {
    expect(defaultEntryUnit({ kind: 'team', teamUnitId: 'u3' })).toEqual({ unitId: 'u3', ambiguous: false });
    expect(defaultEntryUnit({ kind: 'team', teamUnitId: null })).toEqual({ unitId: null, ambiguous: false });
  });
});
