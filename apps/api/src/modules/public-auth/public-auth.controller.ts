import { Body, Controller, Get, Headers, HttpCode, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { PUBLIC_AUTH_ROUTES, PUBLIC_AUTH_SEGMENT, VERIFIED_CLIENT_IP_HEADER } from '@kamito/shared';
import type { Request, Response } from 'express';
import { SsrInternalGuard } from '../../common/guards/ssr-internal.guard.js';
import { Public } from '../access-control/access-decorators.js';
import { AllowWhenPublicAccountsClosed, PublicAccountsOpenGuard } from './public-accounts-open.guard.js';
import { PublicAuthService } from './public-auth.service.js';
import { PublicSessionGuard, type PublicAuthRequest } from './public-session.guard.js';

const R = PUBLIC_AUTH_ROUTES;

/** Exactly the nine routes of contract C1. Callable only by the client's server (SSR secret), never by browsers. */
@Public()
@UseGuards(SsrInternalGuard, PublicAccountsOpenGuard)
@Controller(PUBLIC_AUTH_SEGMENT)
export class PublicAuthController {
  constructor(private readonly service: PublicAuthService) {}

  @Post(R.signUp)
  @HttpCode(202)
  signUp(@Body() body: unknown, @Headers(VERIFIED_CLIENT_IP_HEADER) ip: string | undefined, @Res({ passthrough: true }) res: Response) {
    return this.service.signUp(body, ip, res);
  }

  @Post(R.signIn)
  @HttpCode(200)
  signIn(@Body() body: unknown, @Headers(VERIFIED_CLIENT_IP_HEADER) ip: string | undefined, @Res({ passthrough: true }) res: Response) {
    return this.service.signIn(body, ip, res);
  }

  @Post(R.signOut)
  @AllowWhenPublicAccountsClosed()
  @HttpCode(200)
  signOut(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.service.signOut(req.headers.cookie, res);
  }

  @Post(R.verifyEmail)
  @HttpCode(200)
  verifyEmail(@Body() body: unknown, @Headers(VERIFIED_CLIENT_IP_HEADER) ip: string | undefined, @Res({ passthrough: true }) res: Response) {
    return this.service.verifyEmail(body, ip, res);
  }

  @Post(R.resendVerification)
  @HttpCode(202)
  resendVerification(@Body() body: unknown, @Headers(VERIFIED_CLIENT_IP_HEADER) ip: string | undefined, @Res({ passthrough: true }) res: Response) {
    return this.service.resendVerification(body, ip, res);
  }

  @Post(R.forgotPassword)
  @HttpCode(202)
  forgotPassword(@Body() body: unknown, @Headers(VERIFIED_CLIENT_IP_HEADER) ip: string | undefined, @Res({ passthrough: true }) res: Response) {
    return this.service.forgotPassword(body, ip, res);
  }

  @Post(R.resetPassword)
  @HttpCode(200)
  resetPassword(@Body() body: unknown, @Headers(VERIFIED_CLIENT_IP_HEADER) ip: string | undefined, @Res({ passthrough: true }) res: Response) {
    return this.service.resetPassword(body, ip, res);
  }

  @Get(R.me)
  @UseGuards(PublicSessionGuard)
  me(@Req() req: PublicAuthRequest) {
    return this.service.me(req.publicAuth!.userId);
  }

  @Patch(R.me)
  @UseGuards(PublicSessionGuard)
  updateName(@Req() req: PublicAuthRequest, @Body() body: unknown) {
    return this.service.updateName(req.publicAuth!.userId, body);
  }
}
