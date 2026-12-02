import { describe, expect, it } from 'vitest';
import { assertResultTypeAllowed, assertRetirementPlayed } from './match-write-scope.js';

describe('assertRetirementPlayed', () => {
  const played = [{ score1: 11, score2: 4 }];
  const code = (fn: () => void): unknown => {
    try {
      fn();
      return null;
    } catch (error) {
      return (error as { getResponse(): { code: string } }).getResponse().code;
    }
  };

  it('needs a started match with a point on the board for an umpire', () => {
    expect(code(() => assertRetirementPlayed('UMPIRE', { status: 'SCHEDULED' }, played))).toBe('RETIRED_NEEDS_PLAY');
    expect(code(() => assertRetirementPlayed('UMPIRE', { status: 'LIVE' }, []))).toBe('RETIRED_NEEDS_PLAY');
    expect(code(() => assertRetirementPlayed('UMPIRE', { status: 'LIVE' }, [{ score1: 0, score2: 0 }]))).toBe('RETIRED_NEEDS_PLAY');
    expect(code(() => assertRetirementPlayed('UMPIRE', { status: 'LIVE' }, played))).toBeNull();
  });

  it('does not restrict the desk roles', () => {
    for (const role of ['ADMIN', 'RESULTS_OPERATOR', 'CHIEF_REFEREE'] as const) {
      expect(code(() => assertRetirementPlayed(role, { status: 'SCHEDULED' }, []))).toBeNull();
    }
  });
});

const codeOf = (fn: () => void): unknown => {
  try {
    fn();
    return null;
  } catch (error) {
    return (error as { getResponse(): { code: string } }).getResponse().code;
  }
};

describe('assertResultTypeAllowed', () => {
  it('lets an umpire enter a normal result or a retirement', () => {
    expect(codeOf(() => assertResultTypeAllowed('UMPIRE', 'NORMAL'))).toBeNull();
    expect(codeOf(() => assertResultTypeAllowed('UMPIRE', 'RETIRED'))).toBeNull();
  });

  it('refuses an umpire walkover and disqualification', () => {
    expect(codeOf(() => assertResultTypeAllowed('UMPIRE', 'WALKOVER'))).toBe('RESULT_TYPE_NOT_ALLOWED');
    expect(codeOf(() => assertResultTypeAllowed('UMPIRE', 'DISQUALIFIED'))).toBe('RESULT_TYPE_NOT_ALLOWED');
  });

  it('keeps every result type for the desk roles', () => {
    for (const role of ['ADMIN', 'RESULTS_OPERATOR', 'CHIEF_REFEREE'] as const) {
      for (const type of ['NORMAL', 'WALKOVER', 'RETIRED', 'DISQUALIFIED'] as const) {
        expect(codeOf(() => assertResultTypeAllowed(role, type))).toBeNull();
      }
    }
  });
});
