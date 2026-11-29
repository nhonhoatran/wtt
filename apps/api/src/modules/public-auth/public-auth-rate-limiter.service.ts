import { createHash } from 'node:crypto';
import { HttpException, HttpStatus, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { publicAuthSettings, safeErrorSummary } from '@kamito/shared';
import { rateLimitKey } from '@kamito/shared/rate-limit-key';
import type { Redis } from 'ioredis';
import { API_ENV } from '../../common/config/app-config.module.js';
import type { ApiEnv } from '../../common/config/env-schema.js';
import { REDIS_CONNECTION } from '../queue/redis-connection.provider.js';
import { AppSettingsService } from '../settings/app-settings.service.js';

export type PublicAuthBucket = 'sign-in' | 'sign-up' | 'mail' | 'mail-email' | 'account-lookup' | 'account-write';
export type PublicAccountBucket = Extract<PublicAuthBucket, 'account-lookup' | 'account-write'>;
export type RedisFailureMode = 'open' | 'closed';

const INCR_WITH_EXPIRY = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return count`;

const MAX_SETTING = {
  'sign-in': publicAuthSettings.publicAuthSignInIpMax,
  'sign-up': publicAuthSettings.publicAuthSignUpIpMax,
  mail: publicAuthSettings.publicAuthMailIpMax,
  'mail-email': publicAuthSettings.publicAuthMailEmailMax,
  'account-lookup': publicAuthSettings.publicAccountLookupUserMax,
  'account-write': publicAuthSettings.publicAccountWriteUserMax,
} as const;

/** Fixed-window counters in Redis (shared by every API replica); subjects are hashed so Redis holds no PII. */
@Injectable()
export class PublicAuthRateLimiter {
  private readonly logger = new Logger(PublicAuthRateLimiter.name);

  constructor(
    @Inject(REDIS_CONNECTION) private readonly redis: Redis,
    @Inject(API_ENV) private readonly env: Pick<ApiEnv, 'QUEUE_PREFIX' | 'IP_HASH_SALT'>,
    private readonly settings: AppSettingsService,
  ) {}

  /**
   * Counts one hit and returns the seconds to wait when over the limit, otherwise 0.
   * A Redis outage fails open for 'open' (sign-in must not lock everyone out) and answers 503 for 'closed'.
   */
  async hit(bucket: PublicAuthBucket, subject: string, onRedisError: RedisFailureMode): Promise<number> {
    const [max, windowSeconds] = await Promise.all([
      this.settings.get(MAX_SETTING[bucket]),
      this.settings.get(publicAuthSettings.publicAuthWindowSeconds),
    ]);
    const nowSeconds = Math.floor(Date.now() / 1000);
    const window = Math.floor(nowSeconds / windowSeconds);
    const digest = createHash('sha256').update(`${this.env.IP_HASH_SALT}:${subject}`).digest('hex');
    const key = `${this.env.QUEUE_PREFIX}:public-auth:${bucket}:${digest}:${window}`;
    try {
      const count = Number(await this.redis.eval(INCR_WITH_EXPIRY, 1, key, windowSeconds));
      return count > max ? Math.max(1, (window + 1) * windowSeconds - nowSeconds) : 0;
    } catch (error) {
      this.logger.error({ msg: 'public auth rate limit unavailable', bucket, err: safeErrorSummary(error) });
      if (onRedisError === 'closed') throw new ServiceUnavailableException({ code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable' });
      return 0;
    }
  }

  /** Throws 429 when the per-IP bucket is exhausted; `setRetryAfter` lets the caller put the header on the response. */
  async enforce(bucket: Exclude<PublicAuthBucket, 'mail-email' | PublicAccountBucket>, ip: string, onRedisError: RedisFailureMode, setRetryAfter: (seconds: number) => void): Promise<void> {
    // An IPv6 /64 is one visitor; rotating addresses inside it must not mint fresh buckets.
    const wait = await this.hit(bucket, rateLimitKey(ip), onRedisError);
    if (wait === 0) return;
    setRetryAfter(wait);
    throw new HttpException({ code: 'RATE_LIMITED', message: 'Too many requests' }, HttpStatus.TOO_MANY_REQUESTS);
  }

  /** Per-user cap of the signed-in visitor endpoints; fails closed (503) when Redis is down, 429 + Retry-After when exhausted. */
  async enforceUser(bucket: PublicAccountBucket, publicUserId: string, setRetryAfter: (seconds: number) => void): Promise<void> {
    const wait = await this.hit(bucket, `user:${publicUserId}`, 'closed');
    if (wait === 0) return;
    setRetryAfter(wait);
    throw new HttpException({ code: 'RATE_LIMITED', message: 'Too many requests' }, HttpStatus.TOO_MANY_REQUESTS);
  }

  /** Per-address cap on outgoing mail only: over the cap the mail is skipped silently, sign-in is never blocked. */
  async allowMailTo(email: string): Promise<boolean> {
    try {
      return (await this.hit('mail-email', email, 'closed')) === 0;
    } catch {
      return false;
    }
  }
}
