import { Inject, Injectable, NestMiddleware } from '@nestjs/common';
import { getCookies } from 'better-auth/cookies';
import type { NextFunction, Request, Response } from 'express';
import { API_ENV } from '../../common/config/app-config.module.js';
import type { ApiEnv } from '../../common/config/env-schema.js';
import { AUTH_INSTANCE, type Auth } from './auth-instance.js';
import { invalidSession, mobileBearerCookie } from './mobile-session.js';

/** Only the mobile prefix accepts explicit bearer transport; web cookie/Origin rules remain intact. */
@Injectable()
export class MobileSessionMiddleware implements NestMiddleware {
  private readonly cookieName: string;
  private readonly origin: string;

  constructor(@Inject(AUTH_INSTANCE) auth: Auth, @Inject(API_ENV) env: ApiEnv) {
    this.cookieName = getCookies(auth.options).sessionToken.name;
    this.origin = new URL(env.ADMIN_PUBLIC_URL).origin;
  }

  use(req: Request, res: Response, next: NextFunction): void {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    // Never let an ambient browser session authenticate a mobile route, even alongside a bearer.
    if (req.headers.cookie !== undefined) throw invalidSession();
    if (req.headers.authorization !== undefined) {
      req.headers.cookie = mobileBearerCookie(req.headers.authorization, this.cookieName);
    }
    // In-process Better Auth password operations still check their trusted web Origin.
    // Authentication itself is resolved below by the existing global guards, not by this header.
    req.headers.origin = this.origin;
    next();
  }
}
