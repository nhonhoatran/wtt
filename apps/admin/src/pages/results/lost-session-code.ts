import { isReloginCode } from '../../api/relogin-request';

/** The code of a "session is gone" answer (401 with a re-login code), else null; polls stop on it and are never retried. */
export function lostSessionCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const { statusCode, code } = error as { statusCode?: unknown; code?: unknown };
  return statusCode === 401 && typeof code === 'string' && isReloginCode(code) ? code : null;
}
