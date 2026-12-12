import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Public, RequireSession } from '../access-control/access-decorators.js';
import { requireAuthContext } from './auth-context.js';
import { AllowPendingPasswordChange } from './auth-decorators.js';
import { AuthService } from './auth.service.js';
import { MobileAuthService } from './mobile-auth.service.js';

@Controller('mobile/auth')
@RequireSession()
export class MobileAuthController {
  constructor(private readonly mobile: MobileAuthService, private readonly staff: AuthService) {}

  @Post('sign-in')
  @HttpCode(200)
  @Public()
  signIn(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.mobile.signIn(body, req, res);
  }

  @Get('me')
  @AllowPendingPasswordChange()
  async me(@Req() req: Request) {
    return { data: await this.staff.me(requireAuthContext(req)) };
  }

  @Post('change-password')
  @HttpCode(200)
  @AllowPendingPasswordChange()
  changePassword(@Body() body: unknown, @Req() req: Request) {
    return this.mobile.changePassword(requireAuthContext(req), body, req);
  }

  @Post('sign-out')
  @HttpCode(200)
  @AllowPendingPasswordChange()
  signOut(@Req() req: Request) {
    return this.mobile.signOut(requireAuthContext(req));
  }
}
