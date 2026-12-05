import { applyDecorators, UseGuards } from '@nestjs/common';
import { SsrInternalGuard } from '../../../common/guards/ssr-internal.guard.js';
import { Public } from '../../access-control/access-decorators.js';
import { PublicAccountsOpenGuard } from '../../public-auth/public-accounts-open.guard.js';
import { PublicSessionGuard } from '../../public-auth/public-session.guard.js';

/** Visitor-session route: skips the admin guard, then needs the SSR secret, the open master switch and a verified public session. */
export const PublicAccountRoute = () => applyDecorators(Public(), UseGuards(SsrInternalGuard, PublicAccountsOpenGuard, PublicSessionGuard));
