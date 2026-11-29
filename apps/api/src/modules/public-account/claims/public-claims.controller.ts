import { Body, Controller, Get, HttpCode, Post, Query, Res } from '@nestjs/common';
import { PUBLIC_ACCOUNT_ROUTES, PUBLIC_ACCOUNT_SEGMENT } from '@kamito/shared';
import type { Response } from 'express';
import { PublicAuthRateLimiter } from '../../public-auth/public-auth-rate-limiter.service.js';
import { PublicAccountRoute } from '../common/public-account-route.decorator.js';
import { PublicUserId } from '../common/public-user-id.decorator.js';
import { NewProfileClaimsService } from './new-profile-claims.service.js';
import { PlayerClaimsService } from './player-claims.service.js';
import { PlayerLookupService } from './player-lookup.service.js';

const R = PUBLIC_ACCOUNT_ROUTES;

const retryAfter = (res: Response) => (seconds: number) => {
  res.setHeader('Retry-After', String(seconds));
};

/** Signed-in visitor: find a player, request to claim a profile, or propose a new one. Never logs query or body fields. */
@PublicAccountRoute()
@Controller(PUBLIC_ACCOUNT_SEGMENT)
export class PublicClaimsController {
  constructor(
    private readonly limiter: PublicAuthRateLimiter,
    private readonly lookup: PlayerLookupService,
    private readonly claims: PlayerClaimsService,
    private readonly newProfiles: NewProfileClaimsService,
  ) {}

  @Get(R.lookup)
  async findPlayers(@PublicUserId() userId: string, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    await this.limiter.enforceUser('account-lookup', userId, retryAfter(res));
    return { data: await this.lookup.lookup(query) };
  }

  @Get(R.claims)
  async list(@PublicUserId() userId: string) {
    return { data: await this.claims.list(userId) };
  }

  @Post(R.claims)
  @HttpCode(201)
  async create(@PublicUserId() userId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    await this.limiter.enforceUser('account-write', userId, retryAfter(res));
    return { data: await this.claims.create(userId, body) };
  }

  @Post(R.newProfile)
  @HttpCode(201)
  async createNewProfile(@PublicUserId() userId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    await this.limiter.enforceUser('account-write', userId, retryAfter(res));
    return { data: await this.newProfiles.create(userId, body) };
  }
}
