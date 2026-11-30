import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { ApiError, apiFetch, defaultTimeoutMs, hasNetworkFailure, MATCH_DAY_WRITE_TIMEOUT_MS, subscribeNetworkFailure } from '../src/api/http-client.ts';

// Unit double for the browser fetch: it honours AbortSignal like the real one.
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
function hangingFetch() {
  return (_url, init) => new Promise((_resolve, reject) => {
    if (init.signal.aborted) return reject(new DOMException('aborted', 'AbortError'));
    init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  });
}

test('defaults are 30 s for reads and 75 s for writes; match-day opt-in is 20 s', () => {
  assert.equal(defaultTimeoutMs('GET'), 30_000);
  assert.equal(defaultTimeoutMs('HEAD'), 30_000);
  assert.equal(defaultTimeoutMs('POST'), 75_000);
  assert.equal(defaultTimeoutMs('PATCH'), 75_000);
  assert.equal(MATCH_DAY_WRITE_TIMEOUT_MS, 20_000);
});

test('a silent server ends in TIMEOUT after timeoutMs and does not mark the network as failed', async () => {
  globalThis.fetch = hangingFetch();
  const started = Date.now();
  await assert.rejects(apiFetch('/x', { method: 'POST', body: {}, timeoutMs: 50 }), (error) => error instanceof ApiError && error.statusCode === 0 && error.code === 'TIMEOUT');
  assert.ok(Date.now() - started < 1000);
  assert.equal(hasNetworkFailure(), false);
});

test('timeoutMs 0 disables the timer', async () => {
  globalThis.fetch = async () => {
    await new Promise((resolve) => setTimeout(resolve, 80));
    return jsonResponse({ ok: 1 });
  };
  assert.deepEqual(await apiFetch('/x', { timeoutMs: 0 }), { ok: 1 });
});

test('a caller abort rethrows AbortError, not TIMEOUT', async () => {
  globalThis.fetch = hangingFetch();
  const controller = new AbortController();
  const pending = apiFetch('/x', { signal: controller.signal, timeoutMs: 5000 });
  controller.abort();
  await assert.rejects(pending, (error) => error.name === 'AbortError' && !(error instanceof ApiError));
  await assert.rejects(apiFetch('/x', { signal: controller.signal }), (error) => error.name === 'AbortError');
});

test('the background header goes on GET/HEAD only', async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return jsonResponse({});
  };
  await apiFetch('/a', { background: true });
  await apiFetch('/a', { method: 'HEAD', background: true });
  await apiFetch('/a', { method: 'POST', body: {}, background: true });
  await apiFetch('/a');
  assert.equal(calls[0].init.headers['x-kamito-background'], '1');
  assert.equal(calls[1].init.headers['x-kamito-background'], '1');
  assert.equal(calls[2].init.headers['x-kamito-background'], undefined);
  assert.equal(calls[3].init.headers, undefined);
});

test('a fetch rejection is NETWORK_ERROR and raises the flag until any HTTP response arrives', async () => {
  const seen = [];
  const off = subscribeNetworkFailure(() => seen.push(hasNetworkFailure()));
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(apiFetch('/x'), (error) => error instanceof ApiError && error.code === 'NETWORK_ERROR');
  assert.equal(hasNetworkFailure(), true);
  globalThis.fetch = async () => jsonResponse({ error: { code: 'NOPE', message: 'no' } }, 500);
  await assert.rejects(apiFetch('/x'), (error) => error.code === 'NOPE' && error.statusCode === 500);
  assert.equal(hasNetworkFailure(), false);
  off();
  assert.deepEqual(seen, [true, false]);
});

test('a gateway 502 page does not clear the flag; an error answered by the API does', async () => {
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(apiFetch('/x'));
  assert.equal(hasNetworkFailure(), true);
  globalThis.fetch = async () => new Response('<html>Bad Gateway</html>', { status: 502 });
  await assert.rejects(apiFetch('/x'), (error) => error.statusCode === 502);
  assert.equal(hasNetworkFailure(), true);
  globalThis.fetch = async () => jsonResponse({ error: { code: 'BOOM', message: 'x' } }, 500);
  await assert.rejects(apiFetch('/x'), (error) => error.code === 'BOOM');
  assert.equal(hasNetworkFailure(), false);
});
