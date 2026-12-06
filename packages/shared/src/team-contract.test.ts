import { describe, expect, it } from 'vitest';
import {
  addTeamMemberBody,
  createTeamEntryBody,
  saveLineupBody,
  saveRubberBody,
  setTeamCaptainBody,
  setTieSidesBody,
  TEAM_AUDIT_ACTIONS,
  TEAM_ERROR_CODES,
  updateTeamBody,
} from './team-contract.js';

describe('createTeamEntryBody / updateTeamBody', () => {
  it('trims the name and keeps optional fields', () => {
    expect(createTeamEntryBody.parse({ name: '  Hà Nội A ', club: 'CLB Hà Nội' })).toEqual({ name: 'Hà Nội A', club: 'CLB Hà Nội' });
  });

  it('refuses an empty or too long name and a too long club', () => {
    expect(createTeamEntryBody.safeParse({ name: '   ' }).success).toBe(false);
    expect(createTeamEntryBody.safeParse({ name: '' }).success).toBe(false);
    expect(createTeamEntryBody.safeParse({ name: 'x'.repeat(121) }).success).toBe(false);
    expect(createTeamEntryBody.safeParse({ name: 'A', club: 'x'.repeat(121) }).success).toBe(false);
  });

  it('update is partial but still validates what is sent', () => {
    expect(updateTeamBody.parse({})).toEqual({});
    expect(updateTeamBody.parse({ nameEn: 'Ha Noi A' })).toEqual({ nameEn: 'Ha Noi A' });
    expect(updateTeamBody.safeParse({ name: ' ' }).success).toBe(false);
  });
});

describe('member and captain bodies', () => {
  it('addTeamMemberBody needs a player; the override reason is 3..500 chars', () => {
    expect(addTeamMemberBody.parse({ playerId: 'p1' })).toEqual({ playerId: 'p1' });
    expect(addTeamMemberBody.parse({ playerId: 'p1', overrideReason: ' BTC đồng ý ' })).toEqual({ playerId: 'p1', overrideReason: 'BTC đồng ý' });
    expect(addTeamMemberBody.safeParse({ playerId: '' }).success).toBe(false);
    expect(addTeamMemberBody.safeParse({ playerId: 'p1', overrideReason: 'ab' }).success).toBe(false);
    expect(addTeamMemberBody.safeParse({ playerId: 'p1', overrideReason: 'x'.repeat(501) }).success).toBe(false);
  });

  it('setTeamCaptainBody accepts null to clear', () => {
    expect(setTeamCaptainBody.parse({ playerId: null })).toEqual({ playerId: null });
    expect(setTeamCaptainBody.parse({ playerId: 'p1' })).toEqual({ playerId: 'p1' });
    expect(setTeamCaptainBody.safeParse({}).success).toBe(false);
  });
});

describe('saveLineupBody', () => {
  it('takes a side, slot -> player map and the tie version', () => {
    const body = { side: 1, slots: { A: 'p1', B: 'p2' }, expectedVersion: 0 };
    expect(saveLineupBody.parse(body)).toEqual(body);
  });

  it('refuses side 3, an empty player id and a missing version', () => {
    expect(saveLineupBody.safeParse({ side: 3, slots: {}, expectedVersion: 0 }).success).toBe(false);
    expect(saveLineupBody.safeParse({ side: 2, slots: { A: '' }, expectedVersion: 0 }).success).toBe(false);
    expect(saveLineupBody.safeParse({ side: 2, slots: { A: 'p1' } }).success).toBe(false);
  });
});

describe('saveRubberBody', () => {
  it('defaults resultType to NORMAL', () => {
    const parsed = saveRubberBody.parse({ games: [{ score1: 11, score2: 5 }], confirm: false, expectedVersion: 2 });
    expect(parsed.resultType).toBe('NORMAL');
  });

  it('accepts up to 7 games and a winner side for non-normal results', () => {
    const games = Array.from({ length: 7 }, () => ({ score1: 11, score2: 9 }));
    expect(saveRubberBody.safeParse({ games, confirm: true, expectedVersion: 0 }).success).toBe(true);
    expect(saveRubberBody.safeParse({ games: [], resultType: 'WALKOVER', winnerSide: 2, confirm: true, expectedVersion: 0 }).success).toBe(true);
  });

  it('refuses 8 games, negative points, unknown result types and a missing confirm', () => {
    const games = Array.from({ length: 8 }, () => ({ score1: 11, score2: 9 }));
    expect(saveRubberBody.safeParse({ games, confirm: true, expectedVersion: 0 }).success).toBe(false);
    expect(saveRubberBody.safeParse({ games: [{ score1: -1, score2: 11 }], confirm: true, expectedVersion: 0 }).success).toBe(false);
    expect(saveRubberBody.safeParse({ games: [], resultType: 'BYE', confirm: true, expectedVersion: 0 }).success).toBe(false);
    expect(saveRubberBody.safeParse({ games: [], expectedVersion: 0 }).success).toBe(false);
  });
});

describe('codes', () => {
  it('error codes and audit actions are unique', () => {
    expect(new Set(TEAM_ERROR_CODES).size).toBe(TEAM_ERROR_CODES.length);
    expect(TEAM_ERROR_CODES).toContain('TIE_USE_RUBBERS');
    expect(new Set(TEAM_AUDIT_ACTIONS).size).toBe(TEAM_AUDIT_ACTIONS.length);
    expect(TEAM_AUDIT_ACTIONS).toContain('match.lineup.save');
  });
});

describe('setTieSidesBody', () => {
  it('takes the A-B-C side and the tie version', () => {
    const body = { abcSide: 2, expectedVersion: 3 };
    expect(setTieSidesBody.parse(body)).toEqual(body);
  });

  it('refuses side 0, 3 and a missing version', () => {
    expect(setTieSidesBody.safeParse({ abcSide: 3, expectedVersion: 0 }).success).toBe(false);
    expect(setTieSidesBody.safeParse({ abcSide: 0, expectedVersion: 0 }).success).toBe(false);
    expect(setTieSidesBody.safeParse({ abcSide: 1 }).success).toBe(false);
  });

  it('registers the new codes and audit action', () => {
    expect(TEAM_ERROR_CODES).toEqual(expect.arrayContaining(['TIE_SIDES_NOT_ENABLED', 'TIE_SIDES_REQUIRED', 'TIE_SIDES_LOCKED', 'TEAM_ROSTER_MAX_INVALID', 'TEAM_ROSTER_MAX_TOO_LOW']));
    expect(TEAM_AUDIT_ACTIONS).toContain('match.tieSides.set');
  });
});
