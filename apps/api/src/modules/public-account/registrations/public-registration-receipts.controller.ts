import { Controller, Param, ParseUUIDPipe, Put, Req, Res } from '@nestjs/common';
import { PUBLIC_ACCOUNT_SEGMENT } from '@kamito/shared';
import type { Request, Response } from 'express';
import { PublicAuthRateLimiter } from '../../public-auth/public-auth-rate-limiter.service.js';
import { PublicAccountRoute } from '../common/public-account-route.decorator.js';
import { PublicUserId } from '../common/public-user-id.decorator.js';
import { RegistrationReceiptService } from './registration-receipt.service.js';

/** Raw image body (the JSON parser skips image/*), so the stream is still unread when the service takes it. */
@PublicAccountRoute()
@Controller(PUBLIC_ACCOUNT_SEGMENT)
export class PublicRegistrationReceiptsController {
  constructor(
    private readonly limiter: PublicAuthRateLimiter,
    private readonly receipts: RegistrationReceiptService,
  ) {}

  @Put('registrations/:id/receipt')
  async upload(
    @Param('id', ParseUUIDPipe) id: string,
    @PublicUserId() userId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.limiter.enforceUser('account-write', userId, (seconds) => res.setHeader('Retry-After', String(seconds)));
    return this.receipts.upload(id, userId, req, res);
  }
}
