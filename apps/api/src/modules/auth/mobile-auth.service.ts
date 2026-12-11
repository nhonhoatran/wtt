import { HttpException, Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { getCookies } from 'better-auth/cookies';
import { isAPIError } from 'better-auth/api';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { API_ENV } from '../../common/config/app-config.module.js';
import type { ApiEnv } from '../../common/config/env-schema.js';
import { parseBody } from '../../common/validation/parse-body.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthContext } from './auth-context.js';
import { AUTH_INSTANCE, INVALID_CREDENTIALS, type Auth } from './auth-instance.js';
import { AuthService } from './auth.service.js';
import { LoginIpRateLimiter } from './login-ip-rate-limiter.service.js';
import { mobileBearerCookie, mobileTokenFromCookies } from './mobile-session.js';
import { SessionResolver } from './session-resolver.service.js';

const signInBody = z.object({ email: z.email().max(254), password: z.string().min(1).max(128) }).strict();

@Injectable()
export class MobileAuthService {
  private readonly cookieName: string;
  private readonly origin: string;

  constructor(
    @Inject(AUTH_INSTANCE) private readonly auth: Auth,
    @Inject(API_ENV) env: ApiEnv,
    private readonly sessions: SessionResolver,
    private readonly staff: AuthService,
    private readonly limiter: LoginIpRateLimiter,
    private readonly prisma: PrismaService,
  ) {
    this.cookieName = getCookies(auth.options).sessionToken.name;
    this.origin = new URL(env.ADMIN_PUBLIC_URL).origin;
  }

  async signIn(raw: unknown, req: Request, res: Response) {
    const body = parseBody(signInBody, raw);
    const wait = await this.limiter.hit(req.ip ?? 'unknown');
    if (wait > 0) {
      res.setHeader('Retry-After', String(wait));
      throw new HttpException({ code: 'TOO_MANY_REQUESTS', message: 'Too many sign-in attempts' }, 429);
    }
    let upstream: globalThis.Response;
    try {
      // No incoming cookies, origin, callback URL or forwarding headers enter the library call.
      upstream = await this.auth.api.signInEmail({
        body,
        headers: new Headers({ origin: this.origin, 'x-forwarded-for': req.ip ?? 'unknown' }),
        asResponse: true,
      });
    } catch (error) {
      if (isAPIError(error) && error.statusCode < 500) throw new UnauthorizedException(INVALID_CREDENTIALS);
      throw new ServiceUnavailableException({ code: 'SERVICE_UNAVAILABLE', message: 'Sign-in unavailable' });
    }
    if (upstream.status >= 500) throw new ServiceUnavailableException({ code: 'SERVICE_UNAVAILABLE', message: 'Sign-in unavailable' });
    if (!upstream.ok) throw new UnauthorizedException(INVALID_CREDENTIALS);
    return { data: await this.sessionResult(upstream.headers.getSetCookie()) };
  }

  async changePassword(context: AuthContext, raw: unknown, req: Request) {
    const cookies = await this.staff.changePasswordSession(context, raw, req.headers);
    return { data: await this.sessionResult(cookies) };
  }

  async signOut(context: AuthContext) {
    await this.prisma.session.deleteMany({ where: { id: context.session.id, userId: context.user.id } });
    return { data: { ok: true } };
  }

  private async sessionResult(cookies: string[]) {
    const token = mobileTokenFromCookies(cookies, this.cookieName);
    const context = await this.sessions.resolve({ cookie: mobileBearerCookie(`Bearer ${token}`, this.cookieName) });
    return { token, user: await this.staff.me(context) };
  }
}
