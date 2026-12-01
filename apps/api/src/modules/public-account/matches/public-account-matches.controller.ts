import { Controller, Get, Header } from '@nestjs/common';
import { PUBLIC_ACCOUNT_ROUTES, PUBLIC_ACCOUNT_SEGMENT } from '@kamito/shared';
import { PublicAccountRoute } from '../common/public-account-route.decorator.js';
import { PublicUserId } from '../common/public-user-id.decorator.js';
import { AccountMatchesService } from './account-matches.service.js';

/** The signed-in visitor's own match list: session-scoped, never cached or shared. */
@PublicAccountRoute()
@Controller(PUBLIC_ACCOUNT_SEGMENT)
export class PublicAccountMatchesController {
  constructor(private readonly matches: AccountMatchesService) {}

  @Get(PUBLIC_ACCOUNT_ROUTES.matches)
  @Header('Cache-Control', 'no-store')
  async list(@PublicUserId() userId: string) {
    return { data: await this.matches.list(userId) };
  }
}
