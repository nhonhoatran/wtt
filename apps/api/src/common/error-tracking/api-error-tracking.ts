import type * as SentryNode from '@sentry/node';
import { createErrorReporter, nodeErrorTrackingOptions } from '@kamito/shared';
import type { ApiEnv } from '../config/env-schema.js';

let sdk: typeof SentryNode | undefined;

/** Shared reporter: a no-op until `initApiErrorTracking` ran with a DSN. The SDK is only loaded then. */
export const apiErrorReporter = createErrorReporter({
  init: (options) => sdk?.init(options),
  captureException: (error, context) => sdk?.captureException(error, context),
  flush: (timeoutMs) => sdk?.flush(timeoutMs) ?? Promise.resolve(true),
});

/** Loads and starts the SDK only when a DSN is configured; returns whether it did. */
export async function initApiErrorTracking(env: Pick<ApiEnv, 'ERROR_TRACKING_DSN' | 'APP_ENV'>): Promise<boolean> {
  if (!env.ERROR_TRACKING_DSN) return false;
  sdk = await import('@sentry/node');
  apiErrorReporter.init(nodeErrorTrackingOptions({ dsn: env.ERROR_TRACKING_DSN, environment: env.APP_ENV, service: 'api' }, sdk));
  return true;
}
