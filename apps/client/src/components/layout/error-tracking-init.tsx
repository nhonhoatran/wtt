'use client';

import { useEffect } from 'react';

let report: ((error: unknown) => void) | undefined;

/** Called by the route error boundary; does nothing (and loads nothing) while tracking is off. */
export function reportClientError(error: unknown): void {
  report?.(error);
}

/** Loads the browser SDK chunk only when the layout was given a browser DSN. */
export function ErrorTrackingInit({ dsn, environment }: { dsn: string; environment: string }) {
  useEffect(() => {
    let active = true;
    import('../../lib/error-tracking/browser')
      .then((module) => {
        if (active) report = module.initBrowserErrorTracking(dsn, environment);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [dsn, environment]);
  return null;
}
