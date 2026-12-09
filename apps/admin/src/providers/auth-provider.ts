import type { AuthProvider } from '@refinedev/core';
import { ApiError, apiFetch } from '../api/http-client';
import { hasReloginHandler, isReloginCode, requestRelogin } from '../api/relogin-request';
import { browserStorage, clearAllStoredDrafts } from '../pages/results/match-draft-storage';
import { pickCopy } from '../i18n/define-copy';
import { LOGIN_COPY } from '../pages/login-copy';
import { forgetCurrentUser, loadCurrentUser, rememberSignedOutReason } from './current-user';

interface LoginParams {
  email: string;
  password: string;
  to?: string;
}

export function loginErrorMessage(error: unknown): string {
  const t = pickCopy(LOGIN_COPY);
  if (!(error instanceof ApiError)) return t.loginGeneric;
  if (error.statusCode === 429) return t.loginTooMany(error.retryAfterSeconds ? t.waitSeconds(error.retryAfterSeconds) : t.waitMinutes);
  if (error.statusCode === 401 || error.statusCode === 400) return t.badCredentials;
  return error.message;
}

/** Only same-app paths are followed after sign-in, never another site. */
function safeRedirect(to: string | undefined): string {
  // Browsers treat "/\host" like "//host", so backslashes are refused too.
  return to && to.startsWith('/') && !to.startsWith('//') && !to.includes('\\') ? to : '/';
}

export const authProvider: AuthProvider = {
  login: async ({ email, password, to }: LoginParams) => {
    try {
      await apiFetch('/auth/sign-in/email', { method: 'POST', body: { email, password } });
    } catch (error) {
      return { success: false, error: { name: pickCopy(LOGIN_COPY).loginFailedName, message: loginErrorMessage(error) } };
    }
    const user = await loadCurrentUser(true);
    if (user?.mustChangePassword) return { success: true, redirectTo: '/change-password' };
    return { success: true, redirectTo: safeRedirect(to) };
  },
  logout: async () => {
    await apiFetch('/auth/sign-out', { method: 'POST', body: {} }).catch(() => undefined);
    forgetCurrentUser();
    clearAllStoredDrafts(browserStorage());
    return { success: true, redirectTo: '/login' };
  },
  check: async () => {
    try {
      const user = await loadCurrentUser();
      return user ? { authenticated: true } : { authenticated: false, redirectTo: '/login', logout: true };
    } catch (error) {
      // Only a 401 means signed out; a 5xx or network failure must not bounce the user to /login.
      return { authenticated: false, error: error instanceof Error ? error : new Error(pickCopy(LOGIN_COPY).sessionCheckFailed) };
    }
  },
  onError: async (error: unknown) => {
    if (!(error instanceof ApiError)) return {};
    if (error.statusCode === 401 && isReloginCode(error.code) && hasReloginHandler()) {
      // The re-login modal keeps the page (and what the user typed); its handler signs out if nobody can sign back in.
      void requestRelogin(error.code);
      return {};
    }
    if (error.statusCode === 401) {
      rememberSignedOutReason(error.code);
      forgetCurrentUser();
      return { logout: true, redirectTo: '/login' };
    }
    if (error.code === 'PASSWORD_CHANGE_REQUIRED') return { redirectTo: '/change-password' };
    return {};
  },
  getIdentity: async () => loadCurrentUser().catch(() => null),
  getPermissions: async () => (await loadCurrentUser().catch(() => null))?.role ?? null,
};
