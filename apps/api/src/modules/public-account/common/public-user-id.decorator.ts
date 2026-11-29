import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { PublicAuthRequest } from '../../public-auth/public-session.guard.js';

/** The signed-in visitor's id, set by `PublicSessionGuard`; absent only if the guard was not applied. */
export const PublicUserId = createParamDecorator((_data: unknown, context: ExecutionContext): string => {
  const userId = context.switchToHttp().getRequest<PublicAuthRequest>().publicAuth?.userId;
  if (!userId) throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Unauthorized' });
  return userId;
});
