import { z } from 'zod';

export const PUBLIC_AUTH_SEGMENT = 'public-auth';

export const PUBLIC_AUTH_ROUTES = {
  signUp: 'sign-up',
  signIn: 'sign-in',
  signOut: 'sign-out',
  verifyEmail: 'verify-email',
  resendVerification: 'resend-verification',
  forgotPassword: 'forgot-password',
  resetPassword: 'reset-password',
  me: 'me',
} as const;

export const PUBLIC_AUTH_LOCALES = ['vi', 'en'] as const;
export type PublicAuthLocale = (typeof PUBLIC_AUTH_LOCALES)[number];

export const PUBLIC_AUTH_COOKIE_PREFIX = 'kamito-public';
/** Distinct from the admin `better-auth.*` cookie so the two worlds never read each other's session. */
export const PUBLIC_SESSION_COOKIE = '__Secure-kamito-public.session_token';
export const PUBLIC_SESSION_SECONDS = 2_592_000;

export const PUBLIC_PASSWORD_MIN = 8;
export const PUBLIC_PASSWORD_MAX = 128;
export const PUBLIC_NAME_MAX = 120;
export const PUBLIC_EMAIL_MAX = 254;
const PUBLIC_TOKEN_MAX = 2048;
const PUBLIC_HONEYPOT_MAX = 500;

/** Set by the Next proxy after it resolves the real client IP; the API trusts it only with the SSR secret. */
export const VERIFIED_CLIENT_IP_HEADER = 'x-verified-client-ip';

/** Proxy-level ceiling on page POSTs per client: a process safety cap, not an admin setting. */
export const PUBLIC_AUTH_PAGE_POST_LIMIT = { windowSeconds: 60, maxRequests: 30 } as const;

export const PUBLIC_AUTH_PAGES = ['account', 'sign-in', 'sign-up', 'verify-email', 'forgot-password', 'reset-password'] as const;
export const PUBLIC_PRIVACY_PAGE_SLUG = 'chinh-sach-bao-mat';

export type PublicAuthErrorCode =
  | 'PUBLIC_ACCOUNTS_CLOSED'
  | 'SSR_ONLY'
  | 'CLIENT_IP_REQUIRED'
  | 'VALIDATION_FAILED'
  | 'INVALID_EMAIL_OR_PASSWORD'
  | 'EMAIL_NOT_VERIFIED'
  | 'INVALID_TOKEN'
  | 'UNAUTHORIZED'
  | 'RATE_LIMITED'
  | 'SERVICE_UNAVAILABLE';

export interface PublicAccountUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  createdAt: string;
}

const emailSchema = z.string().trim().toLowerCase().max(PUBLIC_EMAIL_MAX).pipe(z.email());
const nameSchema = z.string().trim().min(1).max(PUBLIC_NAME_MAX);
const passwordSchema = z.string().min(PUBLIC_PASSWORD_MIN).max(PUBLIC_PASSWORD_MAX);
const tokenSchema = z.string().min(1).max(PUBLIC_TOKEN_MAX);
const localeSchema = z.enum(PUBLIC_AUTH_LOCALES);
const honeypotSchema = z.string().max(PUBLIC_HONEYPOT_MAX).optional();

export const publicSignUpBody = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  locale: localeSchema,
  acceptPrivacy: z.literal(true),
  website: honeypotSchema,
});
export const publicSignInBody = z.object({ email: emailSchema, password: passwordSchema, locale: localeSchema });
export const publicTokenBody = z.object({ token: tokenSchema });
export const publicEmailBody = z.object({ email: emailSchema, locale: localeSchema, website: honeypotSchema });
export const publicResetPasswordBody = z.object({ token: tokenSchema, newPassword: passwordSchema });
export const publicUpdateNameBody = z.object({ name: nameSchema });

export type PublicSignUpBody = z.infer<typeof publicSignUpBody>;
export type PublicSignInBody = z.infer<typeof publicSignInBody>;
export type PublicTokenBody = z.infer<typeof publicTokenBody>;
export type PublicEmailBody = z.infer<typeof publicEmailBody>;
export type PublicResetPasswordBody = z.infer<typeof publicResetPasswordBody>;
export type PublicUpdateNameBody = z.infer<typeof publicUpdateNameBody>;
