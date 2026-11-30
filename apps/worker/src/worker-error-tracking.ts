import type * as SentryNode from '@sentry/node';
import { createErrorReporter, nodeErrorTrackingOptions } from '@kamito/shared';
import type { WorkerEnv } from './worker-env.js';

let sdk: typeof SentryNode | undefined;

/** Shared reporter: a no-op until `initWorkerErrorTracking` ran with a DSN. The SDK is only loaded then. */
export const workerErrorReporter = createErrorReporter({
  init: (options) => sdk?.init(options),
  captureException: (error, context) => sdk?.captureException(error, context),
  flush: (timeoutMs) => sdk?.flush(timeoutMs) ?? Promise.resolve(true),
});

/** Loads and starts the SDK only when a DSN is configured; returns whether it did. */
export async function initWorkerErrorTracking(env: Pick<WorkerEnv, 'ERROR_TRACKING_DSN' | 'APP_ENV'>): Promise<boolean> {
  if (!env.ERROR_TRACKING_DSN) return false;
  sdk = await import('@sentry/node');
  workerErrorReporter.init(nodeErrorTrackingOptions({ dsn: env.ERROR_TRACKING_DSN, environment: env.APP_ENV, service: 'worker' }, sdk));
  return true;
}
