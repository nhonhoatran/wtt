import { API_GLOBAL_PREFIX, PUBLIC_AUTH_COOKIE_PREFIX, PUBLIC_AUTH_SEGMENT, PUBLIC_PASSWORD_MAX, PUBLIC_PASSWORD_MIN, PUBLIC_SESSION_SECONDS } from '@kamito/shared';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import type { ApiEnv } from '../../common/config/env-schema.js';
import { publicAuthLogger } from './public-auth-logger.js';
import type { PublicMailKind } from './public-mail-enqueue.service.js';

export const PUBLIC_AUTH_INSTANCE = Symbol('PUBLIC_AUTH_INSTANCE');
/** Never mounted on Express: only the service calls `auth.api` in-process. Used for URLs Better Auth builds internally. */
export const PUBLIC_AUTH_BASE_PATH = `/${API_GLOBAL_PREFIX}/${PUBLIC_AUTH_SEGMENT}`;

const RESET_TOKEN_SECONDS = 3_600;
const VERIFY_TOKEN_SECONDS = 86_400;

export interface PublicMailSink {
  enqueue(kind: PublicMailKind, user: { id: string; email: string }, token: string): void;
}

/**
 * Second Better Auth instance for spectator accounts: own secret, cookie, tables and origin.
 * Verified against better-auth 1.7.21 sources:
 * - requireEmailVerification makes a duplicate sign-up return a generic body after one password hash.
 * - sendVerificationEmail/sendResetPassword receive `{ user, url, token }`; the worker builds its own links from `token`.
 * - verify-email without callbackURL answers JSON and, with autoSignInAfterVerification, sets the session cookie.
 */
export function createPublicAuth(prisma: object, env: Pick<ApiEnv, 'PUBLIC_AUTH_SECRET' | 'PUBLIC_SITE_URL'>, mail: PublicMailSink) {
  const publicOrigin = new URL(env.PUBLIC_SITE_URL).origin;
  return betterAuth({
    appName: 'kamito-public',
    baseURL: publicOrigin,
    basePath: PUBLIC_AUTH_BASE_PATH,
    secret: env.PUBLIC_AUTH_SECRET,
    trustedOrigins: [publicOrigin],
    database: prismaAdapter(prisma, { provider: 'postgresql' }),
    telemetry: { enabled: false },
    logger: publicAuthLogger,
    user: {
      modelName: 'publicUser',
      // Consent timestamp is set by databaseHooks below, never accepted from input.
      additionalFields: { privacyAcceptedAt: { type: 'date', required: false, input: false } },
    },
    session: { modelName: 'publicSession', expiresIn: PUBLIC_SESSION_SECONDS, disableSessionRefresh: true },
    account: { modelName: 'publicAccount' },
    verification: { modelName: 'publicVerification' },
    databaseHooks: {
      user: { create: { before: async (user) => ({ data: { ...user, privacyAcceptedAt: new Date() } }) } },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: false,
      requireEmailVerification: true,
      minPasswordLength: PUBLIC_PASSWORD_MIN,
      maxPasswordLength: PUBLIC_PASSWORD_MAX,
      resetPasswordTokenExpiresIn: RESET_TOKEN_SECONDS,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        mail.enqueue('RESET_PASSWORD', user, token);
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: VERIFY_TOKEN_SECONDS,
      sendVerificationEmail: async ({ user, token }) => {
        mail.enqueue('VERIFY_EMAIL', user, token);
      },
    },
    // Throttling lives in Redis (PublicAuthRateLimiter) so /settings can tune it.
    rateLimit: { enabled: false },
    advanced: {
      cookiePrefix: PUBLIC_AUTH_COOKIE_PREFIX,
      useSecureCookies: true,
      // Explicit: Better Auth silently skips origin/CSRF checks when NODE_ENV=test unless these are set.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      defaultCookieAttributes: { httpOnly: true, secure: true, sameSite: 'lax' },
      // The service sets X-Forwarded-For from the verified IP header, never from the incoming request.
      ipAddress: { ipAddressHeaders: ['x-forwarded-for'] },
    },
  });
}

export type PublicAuth = ReturnType<typeof createPublicAuth>;
