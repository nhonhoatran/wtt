import { describe, expect, it } from 'vitest';
import {
  can,
  canEnterMatch,
  canForceReopen,
  matchScopeOf,
  PERMISSION_ACTIONS,
  PERMISSION_RESOURCES,
  permissionsFor,
  resultTypesFor,
} from './permissions.js';

describe('permission matrix', () => {
  it('grants ADMIN every action on every resource', () => {
    for (const resource of PERMISSION_RESOURCES) {
      for (const action of PERMISSION_ACTIONS) expect(can('ADMIN', resource, action)).toBe(true);
    }
  });

  it('lets RESULTS_OPERATOR enter, confirm and amend scores but not reopen', () => {
    for (const action of ['list', 'read', 'update', 'confirm', 'amend'] as const) {
      expect(can('RESULTS_OPERATOR', 'matches', action)).toBe(true);
    }
    expect(can('RESULTS_OPERATOR', 'matches', 'reopen')).toBe(false);
    expect(can('RESULTS_OPERATOR', 'matches', 'delete')).toBe(false);
  });

  it('gives RESULTS_OPERATOR read-only tournaments and players', () => {
    for (const resource of ['tournaments', 'players'] as const) {
      expect(can('RESULTS_OPERATOR', resource, 'list')).toBe(true);
      expect(can('RESULTS_OPERATOR', resource, 'read')).toBe(true);
      expect(can('RESULTS_OPERATOR', resource, 'create')).toBe(false);
      expect(can('RESULTS_OPERATOR', resource, 'update')).toBe(false);
    }
  });

  it('denies RESULTS_OPERATOR the ADMIN-only groups', () => {
    for (const resource of ['rankings', 'content', 'sponsors', 'settings', 'users', 'audit-logs', 'queues'] as const) {
      for (const action of PERMISSION_ACTIONS) expect(can('RESULTS_OPERATOR', resource, action)).toBe(false);
    }
  });

  it('flattens permissions as resource.action keys', () => {
    const operator = permissionsFor('RESULTS_OPERATOR');
    expect(operator).toContain('matches.confirm');
    expect(operator).not.toContain('users.list');
    expect(permissionsFor('ADMIN')).toHaveLength(PERMISSION_RESOURCES.length * PERMISSION_ACTIONS.length);
  });

  it('denies unknown roles', () => {
    expect(can('GUEST' as never, 'matches', 'read')).toBe(false);
  });
});

describe('officials roles (W6)', () => {
  it('lets UMPIRE read, update and confirm matches (the API limits it to own matches) but not amend or reopen', () => {
    for (const action of ['list', 'read', 'update', 'confirm'] as const) expect(can('UMPIRE', 'matches', action)).toBe(true);
    for (const action of ['amend', 'reopen', 'delete'] as const) {
      expect(can('UMPIRE', 'matches', action)).toBe(false);
    }
    expect(can('UMPIRE', 'tournaments', 'read')).toBe(true);
    expect(can('UMPIRE', 'tournaments', 'update')).toBe(false);
    for (const resource of ['players', 'officials', 'users', 'settings'] as const) {
      expect(can('UMPIRE', resource, 'list')).toBe(false);
    }
  });

  it('lets CHIEF_REFEREE amend, reopen and manage officials, but not users or settings', () => {
    for (const action of ['list', 'read', 'update', 'confirm', 'amend', 'reopen'] as const) {
      expect(can('CHIEF_REFEREE', 'matches', action)).toBe(true);
    }
    for (const action of ['list', 'read', 'update'] as const) {
      expect(can('CHIEF_REFEREE', 'officials', action)).toBe(true);
    }
    expect(can('CHIEF_REFEREE', 'officials', 'create')).toBe(false);
    expect(can('CHIEF_REFEREE', 'players', 'read')).toBe(true);
    expect(can('CHIEF_REFEREE', 'players', 'update')).toBe(false);
    for (const resource of ['users', 'settings'] as const) expect(can('CHIEF_REFEREE', resource, 'list')).toBe(false);
  });

  it('gives RESULTS_OPERATOR officials list/read only', () => {
    expect(can('RESULTS_OPERATOR', 'officials', 'list')).toBe(true);
    expect(can('RESULTS_OPERATOR', 'officials', 'read')).toBe(true);
    expect(can('RESULTS_OPERATOR', 'officials', 'update')).toBe(false);
  });

  it('scopes matches: umpire assigned, others all', () => {
    expect(matchScopeOf('UMPIRE')).toBe('assigned');
    for (const role of ['ADMIN', 'RESULTS_OPERATOR', 'CHIEF_REFEREE'] as const) expect(matchScopeOf(role)).toBe('all');
  });

  it('keeps force reopen ADMIN-only', () => {
    expect(canForceReopen('ADMIN')).toBe(true);
    for (const role of ['RESULTS_OPERATOR', 'UMPIRE', 'CHIEF_REFEREE'] as const) expect(canForceReopen(role)).toBe(false);
  });

  it('limits umpire result types to NORMAL and RETIRED', () => {
    expect(resultTypesFor('UMPIRE')).toEqual(['NORMAL', 'RETIRED']);
    expect(resultTypesFor('CHIEF_REFEREE')).toEqual(['NORMAL', 'WALKOVER', 'RETIRED', 'DISQUALIFIED']);
    expect(resultTypesFor('ADMIN')).toHaveLength(4);
  });

  it('canEnterMatch: assigned scope needs the own match, all scope needs matches.update', () => {
    expect(canEnterMatch('UMPIRE', 'u1', 'u1')).toBe(true);
    expect(canEnterMatch('UMPIRE', 'u1', 'u2')).toBe(false);
    expect(canEnterMatch('UMPIRE', 'u1', null)).toBe(false);
    expect(canEnterMatch('RESULTS_OPERATOR', 'o1', null)).toBe(true);
    expect(canEnterMatch('CHIEF_REFEREE', 'c1', 'u2')).toBe(true);
  });
});

describe('viewIdentity (D4)', () => {
  it('is granted to ADMIN only', () => {
    expect(can('ADMIN', 'players', 'viewIdentity')).toBe(true);
    for (const role of ['RESULTS_OPERATOR', 'UMPIRE', 'CHIEF_REFEREE'] as const) {
      expect(can(role, 'players', 'viewIdentity')).toBe(false);
      expect(permissionsFor(role)).not.toContain('players.viewIdentity');
    }
    expect(permissionsFor('ADMIN')).toContain('players.viewIdentity');
  });
});
