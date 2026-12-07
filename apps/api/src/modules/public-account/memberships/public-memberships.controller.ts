import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import { membershipCodeRequestBody, PUBLIC_ACCOUNT_ROUTES, PUBLIC_ACCOUNT_SEGMENT } from '@kamito/shared';
import type { Response } from 'express';
import { parseBody } from '../../../common/validation/parse-body.js';
import { PublicAuthRateLimiter } from '../../public-auth/public-auth-rate-limiter.service.js';
import { PublicAccountRoute } from '../common/public-account-route.decorator.js';
import { PublicUserId } from '../common/public-user-id.decorator.js';
import { AccountMembershipsService } from './account-memberships.service.js';

/** Signed-in visitor membership view and memo code. The write shares the per-user `account-write` bucket; the read is not limited. */
@PublicAccountRoute()
@Controller(PUBLIC_ACCOUNT_SEGMENT)
export class PublicMembershipsController {
  constructor(
    private readonly limiter: PublicAuthRateLimiter,
    private readonly memberships: AccountMembershipsService,
  ) {}

  @Get(PUBLIC_ACCOUNT_ROUTES.memberships)
  @Header('Cache-Control', 'no-store')
  list(@PublicUserId() userId: string) {
    return this.memberships.list(userId);
  }

  @Post('memberships/:playerId/payment-code')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async requestCode(@Param('playerId', ParseUUIDPipe) playerId: string, @PublicUserId() userId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    await this.limiter.enforceUser('account-write', userId, (seconds) => res.setHeader('Retry-After', String(seconds)));
    return this.memberships.requestCode(userId, playerId, parseBody(membershipCodeRequestBody, body ?? {}).year);
  }
}
