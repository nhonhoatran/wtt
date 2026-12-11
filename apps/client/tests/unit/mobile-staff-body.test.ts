import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/public-rate-limit', () => ({ clientIp: () => '10.0.0.4' }));
vi.mock('../../src/lib/server-env', () => ({ serverEnv: { apiInternalUrl: () => 'http://api.internal' } }));
import { mobileStaffRequest } from '../../src/lib/mobile-staff-route';

const upstreamFetch = vi.fn<typeof fetch>();
function call(body: BodyInit, contentType = 'application/json') {
  return mobileStaffRequest(new Request('https://site.test/api/mobile/staff/v1/auth/sign-in', {
    method: 'POST', body, headers: { 'Content-Type': contentType },
    ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
  }), ['auth', 'sign-in']);
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', upstreamFetch);
  upstreamFetch.mockResolvedValue(Response.json({ data: {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe('native staff gateway body limits', () => {
  it('accepts a JSON body exactly at the byte limit', async () => {
    const body = JSON.stringify({ value: 'x'.repeat(32_756) });
    expect(new TextEncoder().encode(body).byteLength).toBe(32_768);
    expect((await call(body)).status).toBe(200);
    expect(upstreamFetch.mock.calls[0]?.[1]?.body).toBe(body);
  });

  it('enforces bytes rather than characters for a multibyte body', async () => {
    const response = await call(JSON.stringify({ value: 'ế'.repeat(12_000) }));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: { code: 'INVALID_BODY' } });
    expect(upstreamFetch).not.toHaveBeenCalled();
  });

  it('limits a streamed body even without Content-Length', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(' '.repeat(20_000)));
        controller.enqueue(new TextEncoder().encode(' '.repeat(20_000)));
        controller.close();
      },
    });
    expect((await call(stream)).status).toBe(413);
    expect(upstreamFetch).not.toHaveBeenCalled();
  });

  it('does not forward malformed JSON', async () => {
    expect((await call('{"email":')).status).toBe(400);
    expect(upstreamFetch).not.toHaveBeenCalled();
  });

  it.each(['text/plain', 'application/x-www-form-urlencoded', 'application/jsonp', 'application/json, text/plain', 'application/json-patch+json'])(
    'rejects a non-JSON media type %s even when the content parses as JSON', async (contentType) => {
      expect((await call('{}', contentType)).status).toBe(415);
      expect(upstreamFetch).not.toHaveBeenCalled();
    },
  );

  it.each(['application/json; charset=utf-8', 'Application/JSON; Charset=UTF-8', 'application/json ; charset=utf-8'])(
    'accepts the JSON media type with optional parameters and casing: %s', async (contentType) => {
      expect((await call('{}', contentType)).status).toBe(200);
    },
  );
});
