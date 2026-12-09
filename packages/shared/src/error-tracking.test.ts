import { describe, expect, it, vi } from 'vitest';
import { browserErrorTrackingOptions, createErrorReporter, errorTrackingDsnOrigin, nodeErrorTrackingOptions, errorTrackingOptions, scrubErrorEvent } from './error-tracking.js';

const SENTINELS = ['person@example.test', 'tok-9f8e7d6c', '203.0.113.77', 'https://app.example.test/reset?token=abc', 'Nguyen Van Sentinel', 'session=cookie-sentinel'];

/** An event shaped like the SDK's output, with a sentinel in every place PII can hide. */
function dirtyEvent() {
  return {
    event_id: 'e1', timestamp: 1_700_000_000, platform: 'node', level: 'error', environment: 'production', server_name: 'host-203.0.113.77',
    message: 'Nguyen Van Sentinel failed', logentry: { message: 'person@example.test' },
    user: { email: 'person@example.test', ip_address: '203.0.113.77', username: 'Nguyen Van Sentinel' },
    request: { url: 'https://app.example.test/reset?token=abc', headers: { cookie: 'session=cookie-sentinel' }, data: { token: 'tok-9f8e7d6c' } },
    breadcrumbs: [{ message: 'person@example.test' }], extra: { who: 'Nguyen Van Sentinel' }, contexts: { device: { name: '203.0.113.77' } },
    tags: { service: 'api', route: '/players/:id', email: 'person@example.test', queue: 'person@example.test' },
    fingerprint: ['media', 'person@example.test'],
    exception: {
      values: [{
        type: 'Error', value: 'person@example.test tok-9f8e7d6c', mechanism: { type: 'onunhandledrejection', handled: false, data: { who: 'Nguyen Van Sentinel' } },
        stacktrace: { frames: [{ filename: 'https://app.example.test/_next/static/chunks/a.js?token=abc#x', function: 'render', lineno: 10, colno: 4, in_app: true, context_line: 'const u = "person@example.test"', pre_context: ['tok-9f8e7d6c'], vars: { name: 'Nguyen Van Sentinel' } }] },
      }],
    },
  };
}

describe('scrubErrorEvent', () => {
  it('negative control: the unscrubbed fixture carries every sentinel', () => {
    const json = JSON.stringify(dirtyEvent());
    for (const sentinel of SENTINELS) expect(json).toContain(sentinel);
  });

  it('drops every sentinel and keeps type, safe code and frames', () => {
    const original = Object.assign(new TypeError('person@example.test'), { code: 'ERR_INVALID_ARG_TYPE' });
    const scrubbed = scrubErrorEvent(dirtyEvent(), { originalException: original });
    const json = JSON.stringify(scrubbed);
    for (const sentinel of SENTINELS) expect(json).not.toContain(sentinel);
    const [exception] = scrubbed.exception.values;
    expect(exception).toMatchObject({ type: 'TypeError', value: 'ERR_INVALID_ARG_TYPE', mechanism: { type: 'onunhandledrejection', handled: false } });
    expect(exception.stacktrace.frames).toEqual([{ filename: '/_next/static/chunks/a.js', function: 'render', lineno: 10, colno: 4, in_app: true }]);
    expect(scrubbed.tags).toEqual({ service: 'api', route: '/players/:id' });
    expect(scrubbed.fingerprint).toEqual(['media']);
    expect(scrubbed).toMatchObject({ event_id: 'e1', level: 'error', environment: 'production' });
  });

  it('maps an unknown or custom error name to UnknownError and never copies a free-form code', () => {
    const event = { exception: { values: [{ type: 'Nguyen Van Sentinel' }] } };
    expect(scrubErrorEvent(event).exception.values[0]).toEqual({ type: 'UnknownError' });
    const coded = Object.assign(new Error('x'), { code: 'person@example.test' });
    expect(scrubErrorEvent(event, { originalException: coded }).exception.values[0]).toEqual({ type: 'Error' });
  });

  it('labels a cause chain from the last value backwards, so a fetch failure keeps its ECONNREFUSED', () => {
    const thrown = new TypeError('fetch failed', { cause: Object.assign(new Error('connect person@example.test'), { code: 'ECONNREFUSED' }) });
    const event = { exception: { values: [{ type: 'Error', value: 'connect person@example.test' }, { type: 'TypeError', value: 'fetch failed' }] } };
    const { values } = scrubErrorEvent(event, { originalException: thrown }).exception;
    expect(values).toEqual([{ type: 'Error', value: 'ECONNREFUSED' }, { type: 'TypeError' }]);
  });

  it('keeps an event with no exception free of message text', () => {
    expect(JSON.stringify(scrubErrorEvent({ message: 'person@example.test', level: 'info' }))).toBe('{"level":"info"}');
  });
});

describe('errorTrackingOptions', () => {
  it('turns off PII, breadcrumbs and tracing and installs the scrubber', () => {
    const options = errorTrackingOptions({ dsn: 'http://public@127.0.0.1:1/1', environment: 'production', service: 'worker' });
    expect(options).toMatchObject({ sendDefaultPii: false, maxBreadcrumbs: 0, tracePropagationTargets: [], serverName: 'worker', initialScope: { tags: { service: 'worker' } } });
    expect(options.beforeSend).toBe(scrubErrorEvent);
    // Setting any tracesSampleRate would turn tracing on.
    expect(options).not.toHaveProperty('tracesSampleRate');
    expect(options).not.toHaveProperty('traceLifecycle');
  });
});

describe('runtime options', () => {
  const input = { dsn: 'http://public@127.0.0.1:1/1', environment: 'production', service: 'api' } as const;

  it.each(['api', 'worker', 'client'] as const)('node %s: keeps error integrations without process or HTTP sessions', (service) => {
    const strictRejection = { name: 'OnUnhandledRejection' };
    const noSessionHttp = { name: 'Http' };
    const onUnhandledRejectionIntegration = vi.fn().mockReturnValue(strictRejection);
    const httpIntegration = vi.fn().mockReturnValue(noSessionHttp);
    const defaults = [
      { name: 'ProcessSession' }, { name: 'Http' }, { name: 'OnUnhandledRejection' },
      { name: 'OnUncaughtException' }, { name: 'LinkedErrors' }, { name: 'Dedupe' },
    ];
    const options = nodeErrorTrackingOptions({ ...input, service }, { onUnhandledRejectionIntegration, httpIntegration });
    const integrations = options.integrations(defaults);
    expect(onUnhandledRejectionIntegration).toHaveBeenCalledWith({ mode: 'strict' });
    expect(httpIntegration).toHaveBeenCalledWith({ sessions: false });
    expect(integrations).toEqual([...defaults.slice(3), noSessionHttp, strictRejection]);
    expect(integrations.map((integration) => integration.name)).not.toContain('ProcessSession');
    expect(defaults.map((integration) => integration.name)).toContain('ProcessSession');
  });

  it('browser: drops only the session integration', () => {
    const options = browserErrorTrackingOptions({ ...input, service: 'admin' });
    const defaults = [{ name: 'BrowserSession' }, { name: 'GlobalHandlers' }, { name: 'Dedupe' }];
    expect(options.integrations(defaults).map((item) => item.name)).toEqual(['GlobalHandlers', 'Dedupe']);
  });
});

describe('createErrorReporter', () => {
  const sdk = () => ({ init: vi.fn(), captureException: vi.fn(), flush: vi.fn().mockResolvedValue(true) });

  it('is a no-op until init: nothing reaches the SDK', async () => {
    const fake = sdk();
    const reporter = createErrorReporter(fake);
    reporter.report(new Error('x'), { route: '/a' });
    expect(await reporter.flush(10)).toBe(true);
    expect(fake.captureException).not.toHaveBeenCalled();
    expect(fake.flush).not.toHaveBeenCalled();
  });

  it('forwards tags after init, groups queue failures by queue + type and swallows SDK errors', () => {
    const fake = sdk();
    const reporter = createErrorReporter(fake);
    reporter.init({ dsn: 'x' });
    reporter.report(new TypeError('x'), { queue: 'media' });
    expect(fake.captureException).toHaveBeenCalledWith(expect.any(TypeError), { tags: { queue: 'media' }, fingerprint: ['media', 'TypeError'] });
    fake.captureException.mockImplementation(() => { throw new Error('sdk down'); });
    expect(() => reporter.report(new Error('y'))).not.toThrow();
  });
});

describe('errorTrackingDsnOrigin', () => {
  it('returns the origin of an http(s) DSN and ignores anything else', () => {
    expect(errorTrackingDsnOrigin('https://key@o1.ingest.example.test/42')).toBe('https://o1.ingest.example.test');
    expect(errorTrackingDsnOrigin('http://public@127.0.0.1:47811/1')).toBe('http://127.0.0.1:47811');
    for (const bad of [undefined, '', 'not a url', 'javascript:alert(1)', "https://x.test; script-src *", 'https://k@x.test;script-src*/1', "https://k@x.test,'self'/1", "https://k@x.test'/1"]) {
      expect(errorTrackingDsnOrigin(bad)).toBeUndefined();
    }
  });
});
