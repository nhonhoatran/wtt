export const USER_ROLES = ['ADMIN', 'RESULTS_OPERATOR', 'UMPIRE', 'CHIEF_REFEREE'] as const;

export type UserRoleName = (typeof USER_ROLES)[number];

export function isUserRole(value: unknown): value is UserRoleName {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value);
}
