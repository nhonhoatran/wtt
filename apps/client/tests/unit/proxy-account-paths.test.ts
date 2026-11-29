import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';

const { hit, contactHit } = vi.hoisted(() => ({ hit: vi.fn(), contactHit: vi.fn() }));
vi.mock('../../src/lib/public-rate-limit', () => ({ clientIp: () => '192.0.2.1', rateLimitRetryAfter: hit }));
vi.mock('../../src/lib/public-contact-rate-limit', () => ({ contactRateLimitRetryAfter: contactHit }));
vi.mock('../../src/lib/public-data', () => ({ getSiteConfig: vi.fn(), getPlayerProfile: vi.fn(), isUrlPart: () => true }));
vi.mock('../../src/lib/internal-request', () => ({ isInternalHost: () => false }));
import { proxy } from '../../src/proxy';

beforeEach(() => {
  hit.mockReset().mockResolvedValue(null);
  contactHit.mockReset().mockResolvedValue(null);
});

it('marks the per-event register page noindex, and public pages not', async () => {
  for (const path of ['/vi/account/register/giai-1', '/en/account/register/giai-1/', '/vi/account', '/vi/sign-in']) {
    const response = await proxy(new NextRequest(`http://site.test${path}`));
    expect(response.headers.get('x-robots-tag'), path).toBe('noindex, nofollow');
  }
  for (const path of ['/vi/events/giai-1', '/vi/account/register', '/vi/account/register/a/b']) {
    const response = await proxy(new NextRequest(`http://site.test${path}`));
    expect(response.headers.get('x-robots-tag'), path).toBeNull();
  }
});

it('applies the auth POST ceiling to register page server actions', async () => {
  contactHit.mockResolvedValue(11);
  const response = await proxy(new NextRequest('http://site.test/vi/account/register/giai-1', { method: 'POST' }));
  expect(response.status).toBe(429);
  expect(response.headers.get('retry-after')).toBe('11');
  expect(contactHit).toHaveBeenCalledWith('192.0.2.1', { windowSeconds: 60, maxRequests: 30 }, 'auth');
  expect(hit).not.toHaveBeenCalled();
});
