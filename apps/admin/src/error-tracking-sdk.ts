import { captureException, flush, init } from '@sentry/browser';

// Named imports only: the namespace would keep replay and feedback in the lazy chunk.
export const sdk = { init, captureException, flush };
