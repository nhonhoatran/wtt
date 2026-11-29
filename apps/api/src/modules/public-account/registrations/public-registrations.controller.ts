import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import { createRegistrationBody, PUBLIC_ACCOUNT_ROUTES, PUBLIC_ACCOUNT_SEGMENT } from '@kamito/shared';
import type { Response } from 'express';
import { parseBody } from '../../../common/validation/parse-body.js';
import { PublicAuthRateLimiter } from '../../public-auth/public-auth-rate-limiter.service.js';
import { PublicAccountRoute } from '../common/public-account-route.decorator.js';
import { PublicUserId } from '../common/public-user-id.decorator.js';
import { RegistrationCancelService } from './registration-cancel.service.js';
import { RegistrationContextService } from './registration-context.service.js';
import { RegistrationQueryService } from './registration-query.service.js';
import { RegistrationSubmitService } from './registration-submit.service.js';

const R = PUBLIC_ACCOUNT_ROUTES;

/** Signed-in visitor registration requests. Writes share the per-user `account-write` bucket; reads are not limited. */
@PublicAccountRoute()
@Controller(PUBLIC_ACCOUNT_SEGMENT)
export class PublicRegistrationsController {
  constructor(
    private readonly limiter: PublicAuthRateLimiter,
    private readonly context: RegistrationContextService,
    private readonly query: RegistrationQueryService,
    private readonly submitService: RegistrationSubmitService,
    private readonly cancelService: RegistrationCancelService,
  ) {}

  @Get('events/:slug/registration')
  registrationContext(@Param('slug') slug: string, @PublicUserId() userId: string) {
    return this.context.get(slug, userId);
  }

  @Get(R.registrations)
  list(@PublicUserId() userId: string) {
    return this.query.list(userId);
  }

  @Post(R.registrations)
  async submit(@PublicUserId() userId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    await this.limiter.enforceUser('account-write', userId, (seconds) => res.setHeader('Retry-After', String(seconds)));
    return this.submitService.submit(userId, parseBody(createRegistrationBody, body));
  }

  @Post('registrations/:id/cancel')
  @HttpCode(200)
  async cancel(@Param('id', ParseUUIDPipe) id: string, @PublicUserId() userId: string, @Res({ passthrough: true }) res: Response) {
    await this.limiter.enforceUser('account-write', userId, (seconds) => res.setHeader('Retry-After', String(seconds)));
    return this.cancelService.cancel(id, userId);
  }
}
