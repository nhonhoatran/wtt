import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/public-rate-limit', () => ({ clientIp: vi.fn(() => '10.0.0.4') }));
vi.mock('../../src/lib/server-env', () => ({ serverEnv: {
  apiInternalUrl: () => 'http://api.internal:3000',
  ssrSecret: vi.fn(() => { throw new Error('SSR secret must not be read'); }),
} }));
import { mobileStaffRequest } from '../../src/lib/mobile-staff-route';
import { serverEnv } from '../../src/lib/server-env';
import { GET, POST, DELETE, OPTIONS } from '../../src/app/api/mobile/staff/v1/[...parts]/route';

const authorization = `Bearer ${'a'.repeat(32)}.signed%2Fvalue%3D`;
const upstreamFetch = vi.fn<typeof fetch>();
const call = (method = 'GET', path = 'auth/me', headers: HeadersInit = { authorization }, body?: string) =>
  mobileStaffRequest(new Request(`https://site.test/api/mobile/staff/v1/${path}`, {
    method, headers, body,
  }), path.split('/'));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', upstreamFetch);
  upstreamFetch.mockImplementation(async () => Response.json({ data: { id: 'user-1' } }));
});
afterEach(() => vi.unstubAllGlobals());

describe('native staff gateway transport', () => {
  it('forwards only the explicit token and verified IP, without browser cookies or internal secrets', async () => {
    const response = await call('GET', 'auth/me', {
      authorization, 'x-forwarded-for': 'spoofed', 'x-real-ip': 'spoofed',
      'x-ssr-secret': 'injected', 'x-extra': 'injected', origin: 'https://evil.test',
      'x-kamito-background': '1',
    });
    const [url, init] = upstreamFetch.mock.calls[0]!;
    expect(url).toBe('http://api.internal:3000/api/v1/mobile/auth/me');
    expect(init).toMatchObject({ method: 'GET', cache: 'no-store', redirect: 'error' });
    expect(Object.fromEntries(new Headers(init?.headers))).toEqual({
      accept: 'application/json', authorization,
      'x-forwarded-for': '10.0.0.4', 'x-kamito-background': '1',
    });
    expect(serverEnv.ssrSecret).not.toHaveBeenCalled();
    expect(await response.json()).toEqual({ data: { id: 'user-1' } });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Access-Control-Allow-Credentials')).toBeNull();
  });

  it.each(['', 'session=ambient'])('rejects even an empty ambient Cookie header: %s', async (cookie) => {
    expect((await call('GET', 'auth/me', { authorization, cookie })).status).toBe(401);
    expect(upstreamFetch).not.toHaveBeenCalled();
  });

  it.each([undefined, 'Basic credentials', 'Bearer short', `Bearer ${'a'.repeat(2049)}`,
    `${authorization}; session=other`, `${authorization},other`, `Bearer a b${'x'.repeat(25)}`])(
    'rejects missing or malformed authorization %s', async (value) => {
      const response = await call('GET', 'auth/me', value ? { authorization: value } : {});
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: { code: 'BEARER_REQUIRED' } });
      expect(upstreamFetch).not.toHaveBeenCalled();
    },
  );

  it('allows a fresh sign-in without a token, but never accepts existing credentials there', async () => {
    const body = JSON.stringify({ email: 'umpire@test.example', password: 'input-only' });
    const response = await call('POST', 'auth/sign-in', { 'Content-Type': 'application/json' }, body);
    expect(response.status).toBe(200);
    expect(upstreamFetch.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', body });
    expect(new Headers(upstreamFetch.mock.calls[0]?.[1]?.headers).has('authorization')).toBe(false);
    upstreamFetch.mockClear();
    expect((await call('POST', 'auth/sign-in', { authorization })).status).toBe(401);
    expect((await call('POST', 'auth/sign-in', { cookie: 'ambient=1' })).status).toBe(401);
    expect(upstreamFetch).not.toHaveBeenCalled();
  });

  it('does not mark writes as background requests', async () => {
    await call('POST', 'umpire/matches/m-1/finish', { authorization, 'x-kamito-background': '1' });
    expect(new Headers(upstreamFetch.mock.calls[0]?.[1]?.headers).has('x-kamito-background')).toBe(false);
  });

  it('returns only safe headers and a numeric Retry-After from an upstream rejection', async () => {
    const payload = { error: { code: 'TOO_MANY_REQUESTS' } };
    upstreamFetch.mockResolvedValue(Response.json(payload, { status: 429, headers: {
      'Set-Cookie': 'session=secret; HttpOnly', 'Location': 'https://evil.test',
      'Retry-After': '12', 'X-Internal': 'private', 'Access-Control-Allow-Credentials': 'true',
    } }));
    const response = await call();
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual(payload);
    expect(response.headers.get('Retry-After')).toBe('12');
    for (const name of ['Set-Cookie', 'Location', 'X-Internal', 'Access-Control-Allow-Credentials'])
      expect(response.headers.get(name)).toBeNull();
    upstreamFetch.mockResolvedValue(Response.json(payload, { status: 429, headers: { 'Retry-After': 'tomorrow' } }));
    expect((await call()).headers.get('Retry-After')).toBeNull();
  });

  it('answers CORS preflight without credentials or an upstream request', async () => {
    const response = await call('OPTIONS', 'auth/sign-in', {});
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
    expect(response.headers.get('Access-Control-Allow-Methods')).toBe('GET, POST, DELETE, OPTIONS');
    expect(response.headers.get('Access-Control-Allow-Credentials')).toBeNull();
    expect(upstreamFetch).not.toHaveBeenCalled();
  });

  it('rejects unknown routes before any request or credential forwarding', async () => {
    const response = await call('POST', 'admin/users', { authorization });
    expect(response.status).toBe(404);
    expect(upstreamFetch).not.toHaveBeenCalled();
  });

  it('propagates caller cancellation to the upstream request', async () => {
    const abort = new AbortController();
    const request = new Request('https://site.test/api/mobile/staff/v1/auth/me', {
      headers: { authorization }, signal: abort.signal,
    });
    upstreamFetch.mockImplementationOnce(async (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')), { once: true });
    }));
    const pending = mobileStaffRequest(request, ['auth', 'me']);
    // Allow the body-less request to reach fetch before cancelling.
    await vi.waitFor(() => expect(upstreamFetch).toHaveBeenCalledTimes(1));
    abort.abort();
    const response = await pending;
    expect(upstreamFetch.mock.lastCall?.[1]?.signal?.aborted).toBe(true);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: 'UNAVAILABLE' } });
  });

  it('routes each exported HTTP handler through the dynamic parts', async () => {
    const calls = [
      [GET, 'GET', ['auth', 'me']], [POST, 'POST', ['umpire', 'matches', 'm-1', 'finish']],
      [DELETE, 'DELETE', ['umpire', 'matches', 'm-1', 'finish']], [OPTIONS, 'OPTIONS', ['auth', 'sign-in']],
    ] as const;
    for (const [handler, method, parts] of calls) {
      const response = await handler(new Request('https://site.test/api/mobile/staff/v1/ignored', {
        method, headers: { authorization },
      }), { params: Promise.resolve({ parts: [...parts] }) });
      expect(response.status).toBe(method === 'OPTIONS' ? 204 : 200);
      if (method !== 'OPTIONS')
        expect(upstreamFetch.mock.lastCall?.[0]).toBe(`http://api.internal:3000/api/v1/mobile/${parts.join('/')}`);
    }
  });

  it.each([500, 502, 503])('hides upstream failure details for status %s', async (status) => {
    upstreamFetch.mockResolvedValue(Response.json({ error: 'database password' }, { status }));
    const response = await call();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: 'UNAVAILABLE' } });
  });

  it('hides network errors and invalid upstream JSON', async () => {
    upstreamFetch.mockRejectedValueOnce(new Error('internal-host/password'));
    expect(await (await call()).json()).toEqual({ error: { code: 'UNAVAILABLE' } });
    upstreamFetch.mockResolvedValueOnce(new Response('<html>proxy failure</html>'));
    expect((await call()).status).toBe(503);
  });
});
