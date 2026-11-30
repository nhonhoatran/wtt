// Next calls these hooks once per server start / per failed request. Error tracking stays off (and the SDK
// is never imported) unless ERROR_TRACKING_DSN is set in the runtime environment.
const nodeDsn = (): string | undefined => (process.env.NEXT_RUNTIME === 'nodejs' ? process.env.ERROR_TRACKING_DSN || undefined : undefined);
const environment = (): string => process.env.APP_ENV || process.env.NODE_ENV || 'production';

export async function register(): Promise<void> {
  const dsn = nodeDsn();
  if (!dsn) return;
  const { initServerErrorTracking } = await import('./lib/error-tracking/server');
  initServerErrorTracking(dsn, environment());
}

export async function onRequestError(
  error: unknown,
  _request: unknown,
  context: { routePath?: string; routeType?: string },
): Promise<void> {
  if (!nodeDsn()) return;
  const { reportServerError } = await import('./lib/error-tracking/server');
  reportServerError(error, context);
}
