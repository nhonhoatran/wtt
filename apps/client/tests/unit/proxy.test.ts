import { NextRequest } from 'next/server';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { hit, contactHit, site } = vi.hoisted(() => ({ hit: vi.fn(), contactHit: vi.fn(), site: vi.fn() }));
vi.mock('../../src/lib/public-rate-limit', () => ({ clientIp: () => '192.0.2.1', rateLimitRetryAfter: hit }));
vi.mock('../../src/lib/public-contact-rate-limit', () => ({ contactRateLimitRetryAfter: contactHit }));
vi.mock('../../src/lib/public-data', () => ({ getSiteConfig: site, getPlayerProfile: vi.fn(), isUrlPart: () => true }));
vi.mock('../../src/lib/internal-request', () => ({ isInternalHost: (host: string | null) => host === 'internal.test' }));
import { config, proxy } from '../../src/proxy';
import nextConfig from '../../next.config';

beforeEach(() => {
  vi.stubEnv('CSP_MODE', 'report-only');
  hit.mockReset().mockResolvedValue(null);
  contactHit.mockReset().mockResolvedValue(null);
  site.mockReset().mockResolvedValue({ contactRateLimit: { windowSeconds: 60, maxRequests: 3 } });
});
afterEach(() => vi.unstubAllEnvs());

it('passes a trusted per-request nonce to Next and keeps HTML private', async () => {
  const headers = { 'x-nonce': 'attacker', 'content-security-policy': 'default-src *' };
  const first = await proxy(new NextRequest('http://site.test/vi', { headers }));
  const second = await proxy(new NextRequest('http://site.test/vi', { headers }));
  const policy = first.headers.get('content-security-policy-report-only');
  expect(policy).toContain("'strict-dynamic'");
  expect(policy).not.toContain('attacker');
  expect(first.headers.get('x-middleware-request-content-security-policy')).toBe(policy);
  expect(first.headers.get('x-middleware-request-x-nonce')).not.toBe('attacker');
  expect(second.headers.get('content-security-policy-report-only')).not.toBe(policy);
  expect(first.headers.get('cache-control')).toBe('private, no-store');
  expect(first.headers.get('content-security-policy')).toBeNull();
});

it('protects prefetched HTML while keeping it outside the page-view budget', async () => {
  expect(nextConfig.skipProxyUrlNormalize).toBe(true);
  const prefetched: Record<string, string>[] = [{ purpose: 'prefetch' }, { 'next-router-prefetch': '1' }];
  for (const headers of prefetched) {
    expect(unstable_doesMiddlewareMatch({ config, url: 'http://site.test/vi', headers })).toBe(true);
    const response = await proxy(new NextRequest('http://site.test/vi', { headers }));
    expect(response.headers.get('content-security-policy-report-only')).toContain("'nonce-");
  }
  expect(hit).not.toHaveBeenCalled();
});

it('does not let prefetch headers bypass a contact POST limit', async () => {
  contactHit.mockResolvedValue(9);
  const prefetched: Record<string, string>[] = [{ purpose: 'prefetch' }, { 'next-router-prefetch': '1' }];
  for (const headers of prefetched) {
    const response = await proxy(new NextRequest('http://site.test/vi/contact', { method: 'POST', headers }));
    expect(response.status).toBe(429);
  }
  expect(contactHit).toHaveBeenCalledTimes(2);
});

it('uses enforcement only when explicitly configured', async () => {
  vi.stubEnv('CSP_MODE', 'enforce');
  const response = await proxy(new NextRequest('http://site.test/vi'));
  expect(response.headers.get('content-security-policy')).toContain("'strict-dynamic'");
  expect(response.headers.get('content-security-policy-report-only')).toBeNull();
});

it('negotiates a locale without charging the redirect, then charges only the destination page', async () => {
  const redirect = await proxy(new NextRequest('http://site.test/?q=ping', { headers: { 'accept-language': 'en' } }));
  expect(redirect.status).toBe(307);
  expect(redirect.headers.get('location')).toBe('http://site.test/en?q=ping');
  expect(hit).not.toHaveBeenCalled();
  await proxy(new NextRequest('http://site.test/en?q=ping'));
  expect(hit).toHaveBeenCalledExactlyOnceWith('192.0.2.1', true);
});

it('returns an uncached 429 with the limiter retry delay', async () => {
  hit.mockResolvedValue(7);
  const response = await proxy(new NextRequest('http://site.test/vi?q=  '));
  expect(response.status).toBe(429);
  expect(response.headers.get('retry-after')).toBe('7');
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(hit).toHaveBeenCalledWith('192.0.2.1', false);
});

it('keeps internal revalidation behind the host wall and outside the page budget', async () => {
  expect((await proxy(new NextRequest('http://site.test/api/revalidate', { headers: { host: 'site.test' } }))).status).toBe(404);
  expect((await proxy(new NextRequest('http://internal.test/api/revalidate', { headers: { host: 'internal.test' } }))).status).toBe(200);
  expect(hit).not.toHaveBeenCalled();
});

it('blocks a contact POST at the edge with an HTTP 429 and the contact budget', async () => {
  contactHit.mockResolvedValue(9);
  const response = await proxy(new NextRequest('http://site.test/vi/contact', { method: 'POST' }));
  expect(response.status).toBe(429);
  expect(response.headers.get('retry-after')).toBe('9');
  expect(contactHit).toHaveBeenCalledWith('192.0.2.1', { windowSeconds: 60, maxRequests: 3 });
  expect(hit).not.toHaveBeenCalled();
});

it('matches contact posts even when callers spoof prefetch headers', () => {
  for (const locale of ['vi', 'en']) {
    for (const headers of [{ purpose: 'prefetch' }, { 'next-router-prefetch': '1' }]) {
      expect(unstable_doesMiddlewareMatch({ config, url: `http://site.test/${locale}/contact`, headers })).toBe(true);
    }
  }
});

it('charges runtime sitemap requests against the search budget without locale negotiation', async () => {
  const requestHeaders: Record<string, string>[] = [{}, { purpose: 'prefetch' }, { 'next-router-prefetch': '1' }];
  for (const path of ['/sitemap.xml', '/sitemap/0.xml', '/sitemap/123.xml']) {
    for (const headers of requestHeaders) {
      hit.mockClear();
      expect(unstable_doesMiddlewareMatch({ config, url: `http://site.test${path}`, headers })).toBe(true);
      const response = await proxy(new NextRequest(`http://site.test${path}`, { headers }));
      expect(response.headers.get('location')).toBeNull();
      expect(hit).toHaveBeenCalledExactlyOnceWith('192.0.2.1', true);
    }
  }
  expect(unstable_doesMiddlewareMatch({ config, url: 'http://site.test/robots.txt' })).toBe(false);
  for (const icon of ['/icon.svg', '/apple-icon.png', '/favicon.ico']) expect(unstable_doesMiddlewareMatch({ config, url: `http://site.test${icon}` }), icon).toBe(false);
  expect(unstable_doesMiddlewareMatch({ config, url: 'http://site.test/vi/icon.svg' })).toBe(true);
});

it('leaves the service worker, manifest, offline page and PWA icons outside the proxy (no locale redirect, no limiter)', () => {
  for (const path of ['/sw.js', '/manifest.webmanifest', '/offline.html', '/pwa/icon-192.png', '/pwa/icon-maskable-512.png']) {
    expect(unstable_doesMiddlewareMatch({ config, url: `http://site.test${path}` }), path).toBe(false);
  }
  expect(unstable_doesMiddlewareMatch({ config, url: 'http://site.test/vi/sw.js' })).toBe(true);
});

const AUTH_PAGES = ['account', 'sign-in', 'sign-up', 'verify-email', 'forgot-password', 'reset-password'];
const AUTH_LIMIT = { windowSeconds: 60, maxRequests: 30 };

it('limits auth page POSTs with the auth bucket and the fixed 30/60s ceiling, in both languages', async () => {
  contactHit.mockResolvedValue(12);
  for (const page of AUTH_PAGES) {
    contactHit.mockClear();
    const vi = await proxy(new NextRequest(`http://site.test/vi/${page}`, { method: 'POST' }));
    expect(vi.status).toBe(429);
    expect(vi.headers.get('retry-after')).toBe('12');
    expect(await vi.text()).toContain('Bạn thử quá nhiều lần');
    expect(contactHit).toHaveBeenCalledExactlyOnceWith('192.0.2.1', AUTH_LIMIT, 'auth');
    expect(await (await proxy(new NextRequest(`http://site.test/en/${page}/`, { method: 'POST' }))).text()).toBe('Too many requests');
  }
  expect(hit).not.toHaveBeenCalled();
  expect(site).not.toHaveBeenCalled();
});

it('lets an auth POST through under the limit and leaves other POSTs on the page limiter', async () => {
  expect((await proxy(new NextRequest('http://site.test/vi/sign-in', { method: 'POST' }))).status).toBe(200);
  expect(contactHit).toHaveBeenCalledWith('192.0.2.1', AUTH_LIMIT, 'auth');
  contactHit.mockClear();
  await proxy(new NextRequest('http://site.test/vi/events', { method: 'POST' }));
  await proxy(new NextRequest('http://site.test/vi/sign-in/extra', { method: 'POST' }));
  expect(contactHit).not.toHaveBeenCalled();
  expect(hit).toHaveBeenCalledTimes(2);
});

it('keeps the contact POST on its own bucket', async () => {
  await proxy(new NextRequest('http://site.test/en/contact', { method: 'POST' }));
  expect(contactHit).toHaveBeenCalledExactlyOnceWith('192.0.2.1', { windowSeconds: 60, maxRequests: 3 });
});

it('marks account GET/HEAD pages noindex (prefetch too), keeps CSP, and leaves other pages alone', async () => {
  for (const page of AUTH_PAGES) {
    const response = await proxy(new NextRequest(`http://site.test/vi/${page}`));
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(response.headers.get('content-security-policy-report-only')).toContain("default-src 'self'");
  }
  const prefetch = await proxy(new NextRequest('http://site.test/en/account', { headers: { purpose: 'prefetch' } }));
  expect(prefetch.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  expect((await proxy(new NextRequest('http://site.test/en/sign-in', { method: 'HEAD' }))).headers.get('x-robots-tag')).toBe('noindex, nofollow');
  expect((await proxy(new NextRequest('http://site.test/vi/events'))).headers.get('x-robots-tag')).toBeNull();
  expect((await proxy(new NextRequest('http://site.test/vi/pages/account'))).headers.get('x-robots-tag')).toBeNull();
});

it('keeps auth pages inside the proxy matcher', () => {
  for (const page of AUTH_PAGES) {
    expect(unstable_doesMiddlewareMatch({ config, url: `http://site.test/en/${page}` })).toBe(true);
  }
});

it('rejects an exhausted sitemap budget before rendering the expensive route', async () => {
  hit.mockResolvedValue(11);
  const response = await proxy(new NextRequest('http://site.test/sitemap/999.xml'));
  expect(response.status).toBe(429);
  expect(response.headers.get('retry-after')).toBe('11');
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('location')).toBeNull();
});
