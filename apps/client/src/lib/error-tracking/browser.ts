import { captureException, flush, init } from '@sentry/browser';
import { browserErrorTrackingOptions, createErrorReporter } from '@kamito/shared';

// Named imports only: the namespace would keep replay and feedback in the chunk.
const reporter = createErrorReporter({ init, captureException, flush });

/** Lazy chunk: loaded only when the page was rendered with a browser DSN. */
export function initBrowserErrorTracking(dsn: string, environment: string): (error: unknown) => void {
  reporter.init(browserErrorTrackingOptions({ dsn, environment, service: 'client-browser' }));
  return (error) => reporter.report(error);
}
