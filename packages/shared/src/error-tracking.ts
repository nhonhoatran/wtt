import { safeErrorSummary } from './safe-error-summary.js';

/**
 * SDK-free error-tracking helpers shared by api, worker, client and admin.
 * Privacy rule (same as the loggers): events keep the exception type, a safe code and stack frames
 * (file path, function, line). Messages, request data, users, breadcrumbs, extras, contexts and
 * local variables never leave the process.
 */

export type ErrorTrackingService = 'api' | 'worker' | 'client' | 'client-browser' | 'admin';

interface RawFrame { filename?: unknown; function?: unknown; lineno?: unknown; colno?: unknown; in_app?: unknown }
interface RawException { type?: unknown; mechanism?: { type?: unknown; handled?: unknown }; stacktrace?: { frames?: unknown } }
type Loose = Record<string, unknown>;

const KEEP_EVENT_KEYS = ['event_id', 'timestamp', 'platform', 'level', 'environment', 'release', 'sdk', 'type'] as const;
// A hostname can carry an address, so only our own service names pass as server_name.
const SERVICES = new Set<string>(['api', 'worker', 'client', 'client-browser', 'admin']);
const KEEP_TAGS = new Set(['service', 'route', 'route_type', 'queue', 'job']);
// Route templates and queue names only: no '@', '?', '=' or '&', so an e-mail or query string cannot pass.
const SAFE_TAG_VALUE = /^[\w/:.[\]*-]{1,120}$/;
const MAX_FRAMES = 100;
const STRICT_ORIGIN = /^https?:\/\/(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[[0-9a-f:]+\])(?::\d{1,5})?$/i;

const num = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

function safeFilename(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  const path = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? safeUrlPath(value) : value;
  return path.split(/[?#]/)[0]?.slice(0, 300) || undefined;
}

function safeUrlPath(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return '';
  }
}

function scrubFrame(frame: RawFrame): Loose {
  const name = typeof frame.function === 'string' ? frame.function.slice(0, 200) : undefined;
  return {
    filename: safeFilename(frame.filename),
    function: name,
    lineno: num(frame.lineno),
    colno: num(frame.colno),
    in_app: typeof frame.in_app === 'boolean' ? frame.in_app : undefined,
  };
}

function scrubException(value: RawException, original: unknown): Loose {
  const summary = safeErrorSummary(original ?? { name: value.type });
  const frames = value.stacktrace?.frames;
  const mechanism = value.mechanism;
  return {
    type: summary.type,
    ...(summary.code && { value: summary.code }),
    ...(mechanism && { mechanism: { type: typeof mechanism.type === 'string' ? mechanism.type.slice(0, 60) : 'generic', handled: mechanism.handled === true } }),
    ...(Array.isArray(frames) && { stacktrace: { frames: (frames as RawFrame[]).slice(-MAX_FRAMES).map(scrubFrame) } }),
  };
}

function causeAt(error: unknown, depth: number): unknown {
  let current = error;
  for (let step = 0; step < depth; step += 1) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = (current as { cause?: unknown }).cause;
  }
  return current;
}

function scrubTags(tags: unknown): Loose | undefined {
  if (typeof tags !== 'object' || tags === null) return undefined;
  const kept = Object.entries(tags).filter(([key, value]) => KEEP_TAGS.has(key) && typeof value === 'string' && SAFE_TAG_VALUE.test(value));
  return kept.length ? Object.fromEntries(kept) : undefined;
}

/** Allowlist scrub: only fields named here are copied into the outgoing event. */
export function scrubErrorEvent<E extends object>(event: E, hint?: { originalException?: unknown }): E {
  const source = event as Loose;
  const out: Loose = {};
  for (const key of KEEP_EVENT_KEYS) if (typeof source[key] === 'string' || typeof source[key] === 'number' || key === 'sdk') out[key] = source[key];
  if (typeof source.server_name === 'string' && SERVICES.has(source.server_name)) out.server_name = source.server_name;
  const tags = scrubTags(source.tags);
  if (tags) out.tags = tags;
  if (Array.isArray(source.fingerprint)) out.fingerprint = source.fingerprint.filter((item) => typeof item === 'string' && SAFE_TAG_VALUE.test(item));
  const values = (source.exception as { values?: unknown } | undefined)?.values;
  if (Array.isArray(values)) {
    // The SDK lists linked causes first, so the thrown error is the last value and each earlier one is its next `cause`.
    const list = values as RawException[];
    out.exception = { values: list.map((value, index) => scrubException(value, causeAt(hint?.originalException, list.length - 1 - index))) };
  }
  return out as E;
}

/** `http(s)` DSN -> its origin (for the browser CSP `connect-src`); anything else -> undefined. */
export function errorTrackingDsnOrigin(dsn: string | undefined): string | undefined {
  if (!dsn) return undefined;
  try {
    const url = new URL(dsn);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
    // Host characters only: `;`, `,`, quotes and spaces in a DSN must never reach a CSP directive.
    return STRICT_ORIGIN.test(url.origin) ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

export interface ErrorTrackingOptionsInput {
  dsn: string;
  environment: string;
  service: ErrorTrackingService;
}

/** Options for `Sentry.init` in every runtime: no PII, no breadcrumbs, no tracing, scrubbed events. */
export function errorTrackingOptions({ dsn, environment, service }: ErrorTrackingOptionsInput) {
  return {
    dsn,
    environment,
    sendDefaultPii: false,
    maxBreadcrumbs: 0,
    // No tracesSampleRate: any value (even 0) installs the tracing integrations. No targets: no trace headers on outgoing requests.
    tracePropagationTargets: [] as string[],
    serverName: service,
    initialScope: { tags: { service } },
    beforeSend: scrubErrorEvent,
  };
}

/** Node runtimes keep error handlers, disable release-health sessions and retain strict unhandled rejections. */
export function nodeErrorTrackingOptions<I extends { name: string }>(input: ErrorTrackingOptionsInput, sdk: {
  onUnhandledRejectionIntegration(options: { mode: 'strict' }): I;
  httpIntegration(options: { sessions: false }): I;
}) {
  return {
    ...errorTrackingOptions(input),
    integrations: (defaults: I[]): I[] => [
      ...defaults.filter((integration) => !['ProcessSession', 'Http', 'OnUnhandledRejection'].includes(integration.name)),
      sdk.httpIntegration({ sessions: false }),
      sdk.onUnhandledRejectionIntegration({ mode: 'strict' }),
    ],
  };
}

/** Browsers: no session tracking (it posts to the collector on every page view, with the user agent). */
export function browserErrorTrackingOptions(input: ErrorTrackingOptionsInput) {
  return {
    ...errorTrackingOptions(input),
    integrations: <I extends { name: string }>(defaults: I[]): I[] => defaults.filter((integration) => integration.name !== 'BrowserSession'),
  };
}

export interface ErrorTrackingSdk {
  init(options: object): unknown;
  captureException(error: unknown, context?: object): unknown;
  flush(timeoutMs: number): Promise<boolean>;
}

export interface ErrorReporter {
  init(options: object): void;
  /** No-op until `init` ran (DSN unset). Never throws. */
  report(error: unknown, tags?: Record<string, string>): void;
  flush(timeoutMs: number): Promise<boolean>;
}

export function createErrorReporter(sdk: ErrorTrackingSdk): ErrorReporter {
  let active = false;
  return {
    init(options) {
      sdk.init(options);
      active = true;
    },
    report(error, tags) {
      if (!active) return;
      try {
        // Group job failures by queue + type instead of by message/stack.
        const fingerprint = tags?.queue ? [tags.queue, safeErrorSummary(error).type] : undefined;
        sdk.captureException(error, { ...(tags && { tags }), ...(fingerprint && { fingerprint }) });
      } catch {
        // Reporting must never break the caller.
      }
    },
    async flush(timeoutMs) {
      if (!active) return true;
      try {
        return await sdk.flush(timeoutMs);
      } catch {
        return false;
      }
    },
  };
}
