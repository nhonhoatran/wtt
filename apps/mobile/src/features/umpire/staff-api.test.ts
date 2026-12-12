import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/api', () => ({ SITE_URL: 'https://vttf.test' }));
import { sessionExpired, StaffError, staffRequest } from './staff-api';

const transport = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal('fetch', transport);
  transport.mockReset();
  transport.mockResolvedValue(Response.json({ data: { id: 'user-1' } }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('staff API client', () => {
  it('sends a bearer explicitly while excluding ambient cookies and browser caching', async () => {
    expect(await staffRequest('/auth/me', 'signed-token', { background: true })).toEqual({ data: { id: 'user-1' } });
    const [url, init] = transport.mock.calls[0]!;
    expect(url).toBe('https://vttf.test/api/mobile/staff/v1/auth/me');
    expect(init).toMatchObject({ method: 'GET', credentials: 'omit', cache: 'no-store' });
    expect(init?.headers).toEqual({ Accept: 'application/json', Authorization: 'Bearer signed-token', 'x-kamito-background': '1' });
  });

  it('posts sign-in JSON without a pre-existing authorization credential', async () => {
    const body = { email: 'umpire@test.example', password: 'request-only' };
    await staffRequest('/auth/sign-in', null, { method: 'POST', body });
    expect(transport.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body), credentials: 'omit',
    });
  });

  it.each(['https://evil.test', 'auth/me', '/auth/../admin'])(
    'rejects an unsafe path without fetching %s', async (path) => {
      await expect(staffRequest(path, 'token')).rejects.toMatchObject({ statusCode: 0, code: 'UNAVAILABLE' });
      expect(transport).not.toHaveBeenCalled();
    },
  );

  it('preserves rate-limit timing and conflict state for queue reconciliation', async () => {
    const state = { version: 3, lastSeq: 10, recentKeys: ['already-applied'] };
    transport.mockResolvedValueOnce(Response.json({ error: { code: 'POINT_SEQ_CONFLICT', state } }, {
      status: 409, headers: { 'Retry-After': '7' },
    }));
    await expect(staffRequest('/umpire/matches/m-1/points', 'token', { method: 'POST', body: { items: [] } }))
      .rejects.toMatchObject({ statusCode: 409, code: 'POINT_SEQ_CONFLICT', retryAfterSeconds: 7, state });
  });

  it('recognizes expired sessions and mandatory password changes, without treating unrelated failures as expiry', () => {
    expect(sessionExpired(new StaffError(401, 'SESSION_EXPIRED'))).toBe(true);
    expect(sessionExpired(new StaffError(403, 'PASSWORD_CHANGE_REQUIRED'))).toBe(true);
    expect(sessionExpired(new StaffError(403, 'MATCH_NOT_ASSIGNED'))).toBe(false);
    expect(sessionExpired(new StaffError(429, 'TOO_MANY_REQUESTS'))).toBe(false);
    expect(sessionExpired({ statusCode: 401 })).toBe(false);
  });

  it('maps a transport failure to a safe retryable failure without leaking exception details', async () => {
    transport.mockRejectedValueOnce(new Error('internal upstream secret'));
    await expect(staffRequest('/auth/me', 'token')).rejects.toMatchObject({ statusCode: 0, code: 'NETWORK' });
  });

  it('preserves authentication error codes from both API envelopes', async () => {
    transport.mockResolvedValueOnce(Response.json({ error: { code: 'SESSION_IDLE_TIMEOUT' } }, { status: 401 }));
    await expect(staffRequest('/auth/me', 'token')).rejects.toMatchObject({ statusCode: 401, code: 'SESSION_IDLE_TIMEOUT' });
    transport.mockResolvedValueOnce(Response.json({ code: 'PASSWORD_CHANGE_REQUIRED' }, { status: 403 }));
    await expect(staffRequest('/auth/me', 'token')).rejects.toMatchObject({ statusCode: 403, code: 'PASSWORD_CHANGE_REQUIRED' });
  });

  it('preserves a 401 status even when an intermediary returned HTML or an empty body', async () => {
    for (const body of ['', '<html>Unauthorized</html>']) {
      transport.mockResolvedValueOnce(new Response(body, { status: 401 }));
      await expect(staffRequest('/auth/me', 'token')).rejects.toMatchObject({ statusCode: 401 });
    }
  });

  it.each(['', '<html>Forbidden</html>', 'null', '"untrusted-proxy-message"'])(
    'preserves HTTP denial without exposing malformed response content: %s', async (body) => {
      transport.mockResolvedValueOnce(new Response(body, { status: 403 }));
      await expect(staffRequest('/auth/me', 'token')).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    },
  );

  it('keeps a malformed successful body distinct from network or authentication failure', async () => {
    transport.mockResolvedValueOnce(new Response('<html>Proxy error</html>'));
    await expect(staffRequest('/auth/me', 'token')).rejects.toMatchObject({ statusCode: 502, code: 'UNAVAILABLE' });
  });

  it('sends the original idempotency keys unchanged, leaving retries to the queue controller', async () => {
    const items = [{ clientKey: 'stable-client-key', expectedSeq: 3, gameNo: 1, action: 'POINT', side: 1 }];
    await staffRequest('/umpire/matches/m-1/points', 'token', { method: 'POST', body: { items } });
    expect(transport).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(transport.mock.lastCall?.[1]?.body))).toEqual({ items });
  });

  it('removes a caller abort listener once a request has completed', async () => {
    const caller = new AbortController();
    const remove = vi.spyOn(caller.signal, 'removeEventListener');
    await staffRequest('/auth/me', 'token', { signal: caller.signal });
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
    caller.abort();
    expect(transport.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
  });

  it('propagates caller cancellation to the in-flight request', async () => {
    const cancel = new AbortController();
    transport.mockImplementationOnce(async (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')), { once: true });
    }));
    const request = staffRequest('/auth/me', 'token', { signal: cancel.signal });
    const rejected = expect(request).rejects.toMatchObject({ name: 'AbortError' });
    cancel.abort();
    await rejected;
    expect(transport.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });

  it('bounds a stalled request and clears its deadline after completion', async () => {
    vi.useFakeTimers();
    transport.mockImplementationOnce(async (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Timeout', 'AbortError')), { once: true });
    }));
    const request = staffRequest('/auth/me', 'token');
    const rejected = expect(request).rejects.toMatchObject({ statusCode: 0, code: 'NETWORK' });
    await vi.advanceTimersByTimeAsync(20_000);
    await rejected;
    expect(vi.getTimerCount()).toBe(0);
    await staffRequest('/auth/me', 'token');
    expect(vi.getTimerCount()).toBe(0);
  });
});
