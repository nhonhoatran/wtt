import { Module } from '@nestjs/common';
import { API_ENV } from '../../common/config/app-config.module.js';
import type { ApiEnv } from '../../common/config/env-schema.js';
import { SsrInternalGuard } from '../../common/guards/ssr-internal.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { createPublicAuth, PUBLIC_AUTH_INSTANCE } from './public-auth-instance.js';
import { PublicAuthRateLimiter } from './public-auth-rate-limiter.service.js';
import { PublicAuthController } from './public-auth.controller.js';
import { PublicAuthService } from './public-auth.service.js';
import { PublicMailEnqueueService } from './public-mail-enqueue.service.js';
import { PublicAccountsOpenGuard } from './public-accounts-open.guard.js';
import { PublicSessionGuard } from './public-session.guard.js';

@Module({
  controllers: [PublicAuthController],
  providers: [
    SsrInternalGuard,
    PublicSessionGuard,
    PublicAccountsOpenGuard,
    PublicAuthRateLimiter,
    PublicMailEnqueueService,
    {
      provide: PUBLIC_AUTH_INSTANCE,
      inject: [PrismaService, API_ENV, PublicMailEnqueueService],
      useFactory: (prisma: PrismaService, env: ApiEnv, mail: PublicMailEnqueueService) => createPublicAuth(prisma, env, mail),
    },
    PublicAuthService,
  ],
  exports: [PublicSessionGuard, PublicAccountsOpenGuard, PUBLIC_AUTH_INSTANCE, PublicAuthRateLimiter, SsrInternalGuard],
})
export class PublicAuthModule {}
