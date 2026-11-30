import * as Sentry from '@sentry/node';
import { createErrorReporter, nodeErrorTrackingOptions } from '@kamito/shared';

const reporter = createErrorReporter(Sentry);

/** Node runtime of the Next server only; called from `instrumentation.ts` when a DSN is set. */
export function initServerErrorTracking(dsn: string, environment: string): void {
  reporter.init(nodeErrorTrackingOptions({ dsn, environment, service: 'client' }, Sentry));
}

/** Route template (`/[locale]/players/[slug]`) and kind only: never the request URL, headers or body. */
export function reportServerError(error: unknown, route: { routePath?: string; routeType?: string }): void {
  reporter.report(error, {
    ...(route.routePath && { route: route.routePath }),
    ...(route.routeType && { route_type: route.routeType }),
  });
}
