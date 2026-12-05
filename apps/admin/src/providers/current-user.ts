import type { PermissionKey, UserRoleName } from '@kamito/shared';
import { ApiError, apiFetch } from '../api/http-client';

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  role: UserRoleName;
  permissions: PermissionKey[];
  mustChangePassword: boolean;
  listDefaultPageSize: number;
  siteName: { vi: string; en: string };
  /** `site.logoStyle`: WORDMARK shows the VTTF icon in the sider, TEXT the first letter of the site name. */
  logoStyle: 'WORDMARK' | 'TEXT';
}

let pending: Promise<CurrentUser | null> | null = null;
const REASON_KEY = 'kamito.admin.signedOutReason';

/** Cached /auth/me; null when signed out. The API stays the authority on every request. */
export function loadCurrentUser(force = false): Promise<CurrentUser | null> {
  if (!pending || force) {
    pending = apiFetch<{ data: CurrentUser }>('/auth/me')
      .then((res) => res.data)
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.statusCode === 401) {
          rememberSignedOutReason(error.code);
          return null;
        }
        pending = null;
        throw error;
      });
  }
  return pending;
}

export function forgetCurrentUser(): void {
  pending = null;
}

export function rememberSignedOutReason(code: string): void {
  try {
    sessionStorage.setItem(REASON_KEY, code);
  } catch {
    // Storage blocked: the login page simply shows no reason.
  }
}

/** The login page reads this during render, which React may repeat or discard, so reading must not consume it. */
export function peekSignedOutReason(): string | null {
  try {
    return sessionStorage.getItem(REASON_KEY);
  } catch {
    return null;
  }
}

/** Called from an effect (after the login page committed) so the reason is shown once. */
export function clearSignedOutReason(): void {
  try {
    sessionStorage.removeItem(REASON_KEY);
  } catch {
    // Nothing to clear when storage is blocked.
  }
}
