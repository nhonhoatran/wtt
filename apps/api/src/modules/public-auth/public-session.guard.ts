import { CanActivate, ExecutionContext, Inject, Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { safeErrorSummary } from '@kamito/shared';
import { fromNodeHeaders } from 'better-auth/node';
import type { Request } from 'express';
import { PUBLIC_AUTH_INSTANCE, type PublicAuth } from './public-auth-instance.js';

export interface PublicAuthRequest extends Request {
  publicAuth?: { userId: string; sessionId: string };
}

/** Resolves the spectator session from its own cookie only; the admin session never authenticates here. */
@Injectable()
export class PublicSessionGuard implements CanActivate {
  private readonly logger = new Logger(PublicSessionGuard.name);

  constructor(@Inject(PUBLIC_AUTH_INSTANCE) private readonly auth: PublicAuth) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<PublicAuthRequest>();
    // A failing lookup (DB / Better Auth down) is not "signed out": answer 503 so the client does not mask it.
    const found = await this.auth.api.getSession({ headers: fromNodeHeaders(req.headers) }).catch((error: unknown) => {
      this.logger.error({ msg: 'public session lookup failed', err: safeErrorSummary(error) });
      throw new ServiceUnavailableException({ code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable' });
    });
    if (!found || !found.user.emailVerified) throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Unauthorized' });
    req.publicAuth = { userId: found.user.id, sessionId: found.session.id };
    return true;
  }
}
