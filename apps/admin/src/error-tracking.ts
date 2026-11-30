import { browserErrorTrackingOptions, createErrorReporter, errorTrackingDsnOrigin, type ErrorReporter } from '@kamito/shared';

let reporter: ErrorReporter | undefined;

/** Loads the browser SDK chunk only when /config.json carries a DSN; otherwise nothing is fetched. */
export async function initAdminErrorTracking(dsn: string | undefined, environment: string | undefined): Promise<void> {
  if (!dsn || !errorTrackingDsnOrigin(dsn)) return;
  try {
    const { sdk } = await import('./error-tracking-sdk');
    const next = createErrorReporter(sdk);
    next.init(browserErrorTrackingOptions({ dsn, environment: environment || 'production', service: 'admin' }));
    reporter = next;
  } catch {
    // Tracking is optional: a blocked chunk or collector must not stop the admin app.
  }
}

/** No-op until `initAdminErrorTracking` succeeded. */
export function reportAdminError(error: unknown): void {
  reporter?.report(error);
}
