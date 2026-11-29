import { randomUUID } from 'node:crypto';
import { publicAuthSettings } from '@kamito/shared';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AppSettingsService } from '../settings/app-settings.service.js';
import { PublicAuthRateLimiter } from './public-auth-rate-limiter.service.js';

const env = { QUEUE_PREFIX: `${process.env.QUEUE_PREFIX}:rl-test`, IP_HASH_SALT: 'unit-test-salt-unit-test-salt-1234' };

/** Settings read straight from definitions, with per-test overrides: the limiter only needs `get(def)`. */
function settingsWith(overrides: Record<string, number>): AppSettingsService {
  return { get: async (def: { key: string; defaultValue: unknown }) => overrides[def.key] ?? def.defaultValue } as unknown as AppSettingsService;
}

const randomIpv4 = () => `10.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 254) + 1}`;

describe('PublicAuthRateLimiter', () => {
  let redis: Redis;
  let dead: Redis;
  const limits = settingsWith({
    [publicAuthSettings.publicAuthSignUpIpMax.key]: 2,
    [publicAuthSettings.publicAuthMailEmailMax.key]: 1,
    [publicAuthSettings.publicAccountLookupUserMax.key]: 2,
    [publicAuthSettings.publicAccountWriteUserMax.key]: 1,
    [publicAuthSettings.publicAuthWindowSeconds.key]: 3600,
  });

  beforeAll(async () => {
    redis = new Redis(process.env.REDIS_URL!, { enableOfflineQueue: false, maxRetriesPerRequest: null });
    await new Promise<void>((resolve) => (redis.status === 'ready' ? resolve() : redis.once('ready', () => resolve())));
    dead = new Redis('redis://127.0.0.1:1', { enableOfflineQueue: false, lazyConnect: true, retryStrategy: () => null });
    dead.on('error', () => undefined);
  });
  afterAll(async () => {
    await redis.quit();
    dead.disconnect();
  });

  it('allows up to the cap per subject, then returns the seconds left in the window', async () => {
    const limiter = new PublicAuthRateLimiter(redis, env, limits);
    const ip = `ip-${randomUUID()}`;
    expect(await limiter.hit('sign-up', ip, 'closed')).toBe(0);
    expect(await limiter.hit('sign-up', ip, 'closed')).toBe(0);
    const wait = await limiter.hit('sign-up', ip, 'closed');
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(3600);
    expect(await limiter.hit('sign-up', `ip-${randomUUID()}`, 'closed')).toBe(0);
  });

  it('keeps buckets separate and stores only hashed subjects with the queue prefix', async () => {
    const limiter = new PublicAuthRateLimiter(redis, env, limits);
    const subject = `person-${randomUUID()}@example.test`;
    expect(await limiter.allowMailTo(subject)).toBe(true);
    expect(await limiter.allowMailTo(subject)).toBe(false);
    expect(await limiter.hit('sign-up', subject, 'closed')).toBe(0);
    const keys = await redis.keys(`${env.QUEUE_PREFIX}:public-auth:*`);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.some((key) => key.includes(subject) || key.includes('example.test'))).toBe(false);
  });

  it('throws 429 with a Retry-After callback once over the cap', async () => {
    const limiter = new PublicAuthRateLimiter(redis, env, limits);
    const ip = randomIpv4();
    let retryAfter = 0;
    for (let hit = 0; hit < 2; hit++) await limiter.enforce('sign-up', ip, 'closed', () => undefined);
    await expect(limiter.enforce('sign-up', ip, 'closed', (seconds) => { retryAfter = seconds; })).rejects.toMatchObject({ status: 429 });
    expect(retryAfter).toBeGreaterThan(0);
  });

  it('shares one bucket across an IPv6 /64 while IPv4 and other /64s stay separate', async () => {
    const limiter = new PublicAuthRateLimiter(redis, env, limits);
    const net = randomUUID().replace(/-/g, '').slice(0, 8).replace(/(.{4})(.{4})/, '$1:$2');
    const noop = () => undefined;
    await limiter.enforce('sign-up', `2001:${net}:1::1`, 'closed', noop);
    await limiter.enforce('sign-up', `2001:${net}:1:aaaa:bbbb:cccc:dddd`, 'closed', noop);
    await expect(limiter.enforce('sign-up', `2001:${net}:1::ffff`, 'closed', noop)).rejects.toMatchObject({ status: 429 });
    await limiter.enforce('sign-up', `2001:${net}:2::1`, 'closed', noop);
    const v4 = randomIpv4();
    await limiter.enforce('sign-up', v4, 'closed', noop);
    await limiter.enforce('sign-up', v4, 'closed', noop);
    await expect(limiter.enforce('sign-up', v4, 'closed', noop)).rejects.toMatchObject({ status: 429 });
  });

  it('fails open for sign-in style buckets and closed (503) for abuse-prone ones when Redis is unreachable', async () => {
    const limiter = new PublicAuthRateLimiter(dead, env, limits);
    expect(await limiter.hit('sign-in', 'ip', 'open')).toBe(0);
    await expect(limiter.hit('sign-up', 'ip', 'closed')).rejects.toMatchObject({ status: 503 });
    await expect(limiter.enforce('mail', 'ip', 'closed', () => undefined)).rejects.toMatchObject({ status: 503 });
    expect(await limiter.allowMailTo('person@example.test')).toBe(false);
  });

  it('counts per user and bucket for the visitor account endpoints', async () => {
    const limiter = new PublicAuthRateLimiter(redis, env, limits);
    const user = randomUUID();
    const noop = () => undefined;
    await limiter.enforceUser('account-write', user, noop);
    let retryAfter = 0;
    await expect(limiter.enforceUser('account-write', user, (seconds) => { retryAfter = seconds; })).rejects.toMatchObject({ status: 429, response: { code: 'RATE_LIMITED' } });
    expect(retryAfter).toBeGreaterThan(0);
    // Other bucket and other user are untouched.
    await limiter.enforceUser('account-lookup', user, noop);
    await limiter.enforceUser('account-write', randomUUID(), noop);
    const keys = await redis.keys(`${env.QUEUE_PREFIX}:public-auth:account-*`);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.some((key) => key.includes(user))).toBe(false);
  });

  it('answers 503 for account buckets when Redis is unreachable', async () => {
    const limiter = new PublicAuthRateLimiter(dead, env, limits);
    await expect(limiter.enforceUser('account-lookup', randomUUID(), () => undefined)).rejects.toMatchObject({ status: 503 });
  });
});
