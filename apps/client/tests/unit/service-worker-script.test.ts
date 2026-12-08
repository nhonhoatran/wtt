import { describe, expect, it, vi } from 'vitest';
import { activeWorkerSource, retireWorkerSource, workerVersion } from '../../src/lib/pwa/service-worker-script';
import { offlinePageHtml } from '../../src/lib/pwa/offline-page-html';
import { pwaRequestPolicy } from '../../src/lib/pwa/pwa-request-policy';

describe('active worker', () => {
  const source = activeWorkerSource();

  it('is valid script (parses without running)', () => {
    expect(() => new Function(source)).not.toThrow();
  });

  it('embeds the tested policy and the lifecycle steps', () => {
    expect(source).toContain(pwaRequestPolicy.toString());
    for (const part of ['skipWaiting', 'clients.claim', 'navigationPreload', '"vttf-"', '"vttf-static"', "addEventListener('fetch'"]) expect(source).toContain(part);
  });

  it('runs the embedded policy with the same results as the module', () => {
    const declaration = source.slice(source.indexOf('const policy'), source.indexOf("\n\nself.addEventListener('install'"));
    const embedded = new Function(`${declaration}\nreturn policy;`)() as typeof pwaRequestPolicy;
    for (const [href, mode] of [['https://s.test/_next/static/a.js', 'no-cors'], ['https://s.test/vi', 'navigate'], ['https://s.test/api/live/x/1', 'cors']] as const) {
      expect(embedded(href, 'GET', mode, 'https://s.test', false)).toBe(pwaRequestPolicy(href, 'GET', mode, 'https://s.test', false));
    }
  });

  it('never writes pages: only the static cache is put into', () => {
    expect(source.match(/\.put\(/g)).toHaveLength(1);
    expect(source).toContain("response.ok && response.type === 'basic'");
  });

  it('changes its offline cache name when the offline page changes', () => {
    expect(workerVersion('<p>a</p>')).not.toBe(workerVersion('<p>b</p>'));
    expect(workerVersion()).toBe(workerVersion(offlinePageHtml()));
    expect(activeWorkerSource('<p>a</p>')).not.toBe(activeWorkerSource('<p>b</p>'));
  });
});

describe('retire worker', () => {
  const source = retireWorkerSource();

  it('is valid script with no fetch handler, deleting vttf- caches and unregistering', () => {
    expect(() => new Function(source)).not.toThrow();
    expect(source).not.toContain("'fetch'");
    expect(source).toContain('unregister()');
    expect(source).toContain('"vttf-"');
    expect(source).toContain('caches.delete');
    expect(source).not.toContain('navigate(');
  });
});

// Runs the real worker source against stubbed worker globals.
type Handler = (event: unknown) => void;
const ORIGIN = 'https://s.test';
const res = (status: number, type = 'basic') => ({ ok: status >= 200 && status < 300, status, type, clone() { return this; } });

function runWorker(fetchImpl: (request: { url: string }) => Promise<unknown>) {
  const handlers: Record<string, Handler> = {};
  const stores = new Map<string, Map<string, unknown>>();
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, unknown>();
    stores.set(name, store);
    const key = (request: { url?: string } | string) => (typeof request === 'string' ? new URL(request, ORIGIN).href : request.url!);
    return {
      match: async (request: { url?: string } | string) => store.get(key(request)),
      put: async (request: { url: string }, response: unknown) => { store.set(request.url, response); },
      keys: async () => [...store.keys()].map((url) => ({ url })),
      delete: async (request: { url: string }) => store.delete(request.url),
      add: async (request: { url: string }) => { store.set(request.url, res(200)); },
      addAll: async (requests: { url: string }[]) => { requests.forEach((request) => store.set(request.url, res(200))); },
    };
  };
  const selfStub = {
    addEventListener: (name: string, handler: Handler) => { handlers[name] = handler; },
    location: { origin: ORIGIN },
    registration: {},
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
  };
  const fakeRequest = class { url: string; constructor(href: string) { this.url = new URL(href, ORIGIN).href; } };
  new Function('self', 'caches', 'fetch', 'Request', 'Response', activeWorkerSource())(
    selfStub, { open, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name) }, fetchImpl, fakeRequest, { error: () => 'network-error' },
  );
  const lifecycle = async (name: 'install' | 'activate') => {
    let work: Promise<unknown> = Promise.resolve();
    handlers[name]!({ waitUntil: (promise: Promise<unknown>) => { work = promise; } });
    await work;
  };
  const request = (path: string, init: { method?: string; mode?: string; origin?: string; rsc?: boolean } = {}) => ({
    url: `${init.origin ?? ORIGIN}${path}`, method: init.method ?? 'GET', mode: init.mode ?? 'no-cors', headers: { has: () => Boolean(init.rsc) },
  });
  const dispatch = async (req: ReturnType<typeof request>) => {
    let answer: Promise<unknown> | undefined;
    handlers.fetch!({ request: req, preloadResponse: Promise.resolve(undefined), respondWith: (promise: Promise<unknown>) => { answer = promise; } });
    return answer === undefined ? 'not-intercepted' : await answer;
  };
  return { stores, lifecycle, dispatch, request };
}

describe('active worker behaviour (stubbed worker globals)', () => {
  it('stores only ok + basic static responses; 404 and cross-type responses are returned but not cached', async () => {
    const responses: Record<string, ReturnType<typeof res>> = { '/_next/static/ok.js': res(200), '/_next/static/missing.js': res(404), '/_next/static/opaque.js': res(200, 'cors') };
    const worker = runWorker(async (req) => responses[new URL(req.url).pathname]);
    for (const path of Object.keys(responses)) await worker.dispatch(worker.request(path));
    expect([...worker.stores.get('vttf-static')!.keys()]).toEqual([`${ORIGIN}/_next/static/ok.js`]);
  });

  it('navigations are network only: a 500 is returned as it is and nothing is stored', async () => {
    const failure = res(500);
    const worker = runWorker(async () => failure);
    expect(await worker.dispatch(worker.request('/vi/news', { mode: 'navigate' }))).toBe(failure);
    expect(worker.stores.has('vttf-static')).toBe(false);
  });

  it('a network error on navigation shows the offline page installed earlier', async () => {
    let online = true;
    const worker = runWorker(async () => { if (!online) throw new TypeError('offline'); return res(200); });
    await worker.lifecycle('install');
    online = false;
    const answer = await worker.dispatch(worker.request('/vi/news', { mode: 'navigate' }));
    expect(answer).toBe(await (await [...worker.stores.entries()].find(([name]) => name.startsWith('vttf-offline-'))![1].get(`${ORIGIN}/offline.html`)));
  });

  it('serves the brand icons from the versioned cache, not from vttf-static', async () => {
    const fetchSpy = vi.fn(async () => res(200));
    const worker = runWorker(fetchSpy);
    await worker.lifecycle('install');
    fetchSpy.mockClear();
    expect(await worker.dispatch(worker.request('/icon.svg'))).toMatchObject({ ok: true });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(worker.stores.has('vttf-static')).toBe(false);
  });

  it('does not intercept API, RSC, POST or cross-origin requests', async () => {
    const worker = runWorker(async () => res(200));
    for (const req of [
      worker.request('/api/live/x/1', { mode: 'cors' }), worker.request('/vi/news', { mode: 'cors', rsc: true }),
      worker.request('/vi/contact', { method: 'POST', mode: 'navigate' }), worker.request('/_next/static/a.js', { origin: 'https://cdn.test' }),
    ]) expect(await worker.dispatch(req)).toBe('not-intercepted');
  });
});
