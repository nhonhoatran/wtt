import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { publicAuthSettings } from '@kamito/shared';
import { AppSettingsService } from '../settings/app-settings.service.js';

export const ALLOW_WHEN_PUBLIC_ACCOUNTS_CLOSED = 'allowWhenPublicAccountsClosed';

/** Marks a visitor route that must keep answering while the master switch is off (sign-out). */
export const AllowWhenPublicAccountsClosed = () => SetMetadata(ALLOW_WHEN_PUBLIC_ACCOUNTS_CLOSED, true);

/**
 * Master switch `publicAccounts.enabled`. Runs before request validation and the auth library (malformed JSON still gets 400 from the body parser), so a closed
 * answer reveals nothing about emails or sessions. Sessions are kept (dormant), never revoked.
 */
@Injectable()
export class PublicAccountsOpenGuard implements CanActivate {
  constructor(
    private readonly settings: AppSettingsService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean | undefined>(ALLOW_WHEN_PUBLIC_ACCOUNTS_CLOSED, [context.getHandler(), context.getClass()])) return true;
    if (await this.settings.get(publicAuthSettings.publicAccountsEnabled)) return true;
    throw new ForbiddenException({ code: 'PUBLIC_ACCOUNTS_CLOSED', message: 'Public accounts are closed' });
  }
}
