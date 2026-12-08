import type { UserRoleName } from './user-role.js';

export const PERMISSION_ACTIONS = [
  'list',
  'read',
  'create',
  'update',
  'delete',
  'confirm',
  'amend',
  'reopen',
  'publish',
  'manage',
  // Reveal the full national ID (CCCD); ADMIN only (D4), always audited and step-up protected.
  'viewIdentity',
] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

/** Resources follow the admin menu groups; resources are added here, roles only when the rights differ (W6 officials). */
export const PERMISSION_RESOURCES = [
  'tournaments',
  'matches',
  'players',
  'rankings',
  'content',
  'sponsors',
  'media',
  'settings',
  'users',
  'audit-logs',
  'queues',
  'officials',
] as const;
export type PermissionResource = (typeof PERMISSION_RESOURCES)[number];

type Grant = readonly PermissionAction[] | 'all';

const READ_ONLY: Grant = ['list', 'read'];

/** Single source of truth: the API guard enforces it, the admin UI only hides what it denies. */
export const PERMISSION_MATRIX: Record<UserRoleName, Partial<Record<PermissionResource, Grant>>> = {
  ADMIN: Object.fromEntries(PERMISSION_RESOURCES.map((resource) => [resource, 'all'])),
  RESULTS_OPERATOR: {
    tournaments: READ_ONLY,
    players: READ_ONLY,
    // reopen / force-reopen stay ADMIN-only.
    matches: ['list', 'read', 'update', 'confirm', 'amend'],
    officials: READ_ONLY,
  },
  // update / confirm are limited to the umpire's own matches by the API (assertMayWrite, MATCH_SCOPE 'assigned'),
  // and check-in (also matches.update) is refused for this role.
  UMPIRE: {
    tournaments: READ_ONLY,
    matches: ['list', 'read', 'update', 'confirm'],
  },
  CHIEF_REFEREE: {
    tournaments: READ_ONLY,
    players: READ_ONLY,
    matches: ['list', 'read', 'update', 'confirm', 'amend', 'reopen'],
    officials: ['list', 'read', 'update'],
  },
};

export type MatchScope = 'all' | 'assigned';

/** Which matches a role may enter results for: every match, or only those it umpires. */
export const MATCH_SCOPE: Record<UserRoleName, MatchScope> = {
  ADMIN: 'all',
  RESULTS_OPERATOR: 'all',
  UMPIRE: 'assigned',
  CHIEF_REFEREE: 'all',
};

export const matchScopeOf = (role: UserRoleName): MatchScope => MATCH_SCOPE[role];

/** Force reopen (past the downstream-impact check) stays ADMIN-only. */
export const canForceReopen = (role: UserRoleName): boolean => role === 'ADMIN';

export type EnteredResultType = 'NORMAL' | 'WALKOVER' | 'RETIRED' | 'DISQUALIFIED';

const ALL_RESULT_TYPES: readonly EnteredResultType[] = ['NORMAL', 'WALKOVER', 'RETIRED', 'DISQUALIFIED'];
const UMPIRE_RESULT_TYPES: readonly EnteredResultType[] = ['NORMAL', 'RETIRED'];

/** Result types a role may enter; walkover and disqualification are decisions of the chief referee or staff. */
export const resultTypesFor = (role: UserRoleName): readonly EnteredResultType[] =>
  role === 'UMPIRE' ? UMPIRE_RESULT_TYPES : ALL_RESULT_TYPES;

/** Whether `viewerId` may enter a result on a match whose effective umpire is `umpireId`. */
export function canEnterMatch(role: UserRoleName, viewerId: string, umpireId: string | null): boolean {
  if (matchScopeOf(role) === 'all') return can(role, 'matches', 'update');
  // Ownership only: the matches.update grant is checked separately by the permission guard.
  return umpireId !== null && umpireId === viewerId;
}

export function can(role: UserRoleName, resource: PermissionResource, action: PermissionAction): boolean {
  const grant = PERMISSION_MATRIX[role]?.[resource];
  if (!grant) return false;
  return grant === 'all' || grant.includes(action);
}

export type PermissionKey = `${PermissionResource}.${PermissionAction}`;

/** Flattened "resource.action" list sent to the admin UI by /auth/me. */
export function permissionsFor(role: UserRoleName): PermissionKey[] {
  return PERMISSION_RESOURCES.flatMap((resource) =>
    PERMISSION_ACTIONS.filter((action) => can(role, resource, action)).map(
      (action) => `${resource}.${action}` as PermissionKey,
    ),
  );
}
