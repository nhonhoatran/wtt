import { isIP } from 'node:net';
import { HttpException, Inject, Injectable, Logger, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import {
  publicEmailBody, publicResetPasswordBody, publicSignInBody, publicSignUpBody, publicTokenBody, publicUpdateNameBody,
  safeErrorSummary, type PublicAccountUser,
} from '@kamito/shared';
import type { Response } from 'express';
import { API_ENV } from '../../common/config/app-config.module.js';
import type { ApiEnv } from '../../common/config/env-schema.js';
import { parseBody } from '../../common/validation/parse-body.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PUBLIC_AUTH_INSTANCE, type PublicAuth } from './public-auth-instance.js';
import { PublicAuthRateLimiter } from './public-auth-rate-limiter.service.js';
import {
  authHeaders, callAuth, clearSessionCookie, isOk, relaySetCookies, sessionCookiePair, toAccountUser, type AuthCall,
} from './public-auth-response.js';

const ACCEPTED = { data: { accepted: true } } as const;
const unavailable = () => new ServiceUnavailableException({ code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable' });
const invalidToken = () => new HttpException({ code: 'INVALID_TOKEN', message: 'Invalid or expired token' }, 400);
const invalidCredentials = () => new HttpException({ code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' }, 401);

/**
 * One method per route. Better Auth runs in-process (never mounted) and every outcome is normalised here so
 * responses do not reveal whether an email exists. Contract: packages/shared public-auth-contract.ts (C1).
 */
@Injectable()
export class PublicAuthService {
  private readonly logger = new Logger(PublicAuthService.name);
  private readonly origin: string;

  constructor(
    @Inject(PUBLIC_AUTH_INSTANCE) private readonly auth: PublicAuth,
    @Inject(API_ENV) env: ApiEnv,
    private readonly limiter: PublicAuthRateLimiter,
    private readonly prisma: PrismaService,
  ) {
    this.origin = new URL(env.PUBLIC_SITE_URL).origin;
  }

  async signUp(raw: unknown, ipHeader: string | undefined, res: Response) {
    const body = parseBody(publicSignUpBody, raw);
    const ip = requireIp(ipHeader);
    if (body.website) return ACCEPTED;
    await this.limiter.enforce('sign-up', ip, 'closed', this.setRetryAfter(res));
    const call = await callAuth(body.locale, () => this.auth.api.signUpEmail({ body: { name: body.name, email: body.email, password: body.password }, headers: authHeaders(this.origin, ip), asResponse: true }));
    // Any 2xx/4xx looks the same (duplicates included) and no cookie is ever sent: sign-up cannot sign anyone in.
    return this.acceptOrUnavailable(call, 'sign-up');
  }

  async signIn(raw: unknown, ipHeader: string | undefined, res: Response) {
    const body = parseBody(publicSignInBody, raw);
    const ip = requireIp(ipHeader);
    await this.limiter.enforce('sign-in', ip, 'open', this.setRetryAfter(res));
    const call = await callAuth(body.locale, () => this.auth.api.signInEmail({ body: { email: body.email, password: body.password }, headers: authHeaders(this.origin, ip), asResponse: true }));
    if (call.status === 403) throw new HttpException({ code: 'EMAIL_NOT_VERIFIED', message: 'Email not verified' }, 403);
    if (call.status >= 500) throw this.failed(call, 'sign-in');
    const user = isOk(call) ? toAccountUser(call.json?.user) : null;
    if (!user) throw invalidCredentials();
    relaySetCookies(call.setCookies, res);
    return { data: user };
  }

  async signOut(cookie: string | undefined, res: Response) {
    const call = await callAuth(undefined, () => this.auth.api.signOut({ headers: authHeaders(this.origin, '127.0.0.1', cookie), asResponse: true }));
    if (call.setCookies.length > 0) relaySetCookies(call.setCookies, res);
    else clearSessionCookie(res);
    return { data: { ok: true } };
  }

  async verifyEmail(raw: unknown, ipHeader: string | undefined, res: Response) {
    const { token } = parseBody(publicTokenBody, raw);
    const ip = requireIp(ipHeader);
    await this.limiter.enforce('sign-in', ip, 'open', this.setRetryAfter(res));
    const call = await callAuth(undefined, () => this.auth.api.verifyEmail({ query: { token }, headers: authHeaders(this.origin, ip), asResponse: true }));
    if (call.status >= 500) throw this.failed(call, 'verify-email');
    // A used token for an already verified account succeeds without a session: that is not a sign-in, so it reads as invalid.
    const cookie = isOk(call) ? sessionCookiePair(call.setCookies) : undefined;
    if (!cookie) throw invalidToken();
    const session = await this.auth.api.getSession({ headers: authHeaders(this.origin, ip, cookie) });
    const user = toAccountUser(session?.user);
    if (!user) throw invalidToken();
    relaySetCookies(call.setCookies, res);
    return { data: user };
  }

  async resendVerification(raw: unknown, ipHeader: string | undefined, res: Response) {
    return this.requestMail(raw, ipHeader, res, 'resend-verification', (email, ip) => this.auth.api.sendVerificationEmail({ body: { email }, headers: authHeaders(this.origin, ip), asResponse: true }));
  }

  async forgotPassword(raw: unknown, ipHeader: string | undefined, res: Response) {
    return this.requestMail(raw, ipHeader, res, 'forgot-password', (email, ip) => this.auth.api.requestPasswordReset({ body: { email }, headers: authHeaders(this.origin, ip), asResponse: true }));
  }

  async resetPassword(raw: unknown, ipHeader: string | undefined, res: Response) {
    const { token, newPassword } = parseBody(publicResetPasswordBody, raw);
    const ip = requireIp(ipHeader);
    await this.limiter.enforce('sign-in', ip, 'open', this.setRetryAfter(res));
    const call = await callAuth(undefined, () => this.auth.api.resetPassword({ body: { token, newPassword }, headers: authHeaders(this.origin, ip), asResponse: true }));
    if (call.status >= 500) throw this.failed(call, 'reset-password');
    if (!isOk(call)) throw invalidToken();
    return { data: { ok: true } };
  }

  async me(userId: string): Promise<{ data: PublicAccountUser }> {
    const row = await this.prisma.publicUser.findUnique({ where: { id: userId }, select: { id: true, email: true, name: true, emailVerified: true, createdAt: true } });
    const user = toAccountUser(row);
    if (!user) throw new HttpException({ code: 'UNAUTHORIZED', message: 'Unauthorized' }, 401);
    return { data: user };
  }

  async updateName(userId: string, raw: unknown): Promise<{ data: PublicAccountUser }> {
    const { name } = parseBody(publicUpdateNameBody.strict(), raw);
    await this.prisma.publicUser.update({ where: { id: userId }, data: { name } });
    return this.me(userId);
  }

  /** Resend and forgot share limits, honeypot and the constant 202: Better Auth's own result is ignored. */
  private async requestMail(raw: unknown, ipHeader: string | undefined, res: Response, label: string, run: (email: string, ip: string) => Promise<globalThis.Response>) {
    const body = parseBody(publicEmailBody, raw);
    const ip = requireIp(ipHeader);
    if (body.website) return ACCEPTED;
    await this.limiter.enforce('mail', ip, 'closed', this.setRetryAfter(res));
    const call = await callAuth(body.locale, () => run(body.email, ip));
    return this.acceptOrUnavailable(call, label);
  }

  private acceptOrUnavailable(call: AuthCall, label: string) {
    if (call.status >= 500) throw this.failed(call, label);
    return ACCEPTED;
  }

  private failed(call: AuthCall, label: string): ServiceUnavailableException {
    this.logger.error({ msg: 'public auth upstream failure', route: label, status: call.status, err: safeErrorSummary(call.json) });
    return unavailable();
  }

  private setRetryAfter(res: Response): (seconds: number) => void {
    return (seconds) => { res.setHeader('Retry-After', String(seconds)); };
  }
}

function requireIp(header: string | undefined): string {
  if (!header || isIP(header) === 0) throw new UnprocessableEntityException({ code: 'CLIENT_IP_REQUIRED', message: 'Client IP required' });
  return header;
}
