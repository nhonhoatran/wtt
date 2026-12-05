import type { Request } from 'express';

export const REPORT_GAP_MS = 60_000;

/** Deliberate 5xx codes (and client aborts) that can repeat on every request while a dependency is away. */
export const THROTTLED_REPORT_CODES = [
  'QUEUES_UNAVAILABLE',
  'QUEUE_UNAVAILABLE',
  'DB_BUSY_RETRY',
  'SERVICE_UNAVAILABLE',
  'RECEIPT_UPLOAD_UNAVAILABLE',
  'CLIENT_ABORTED',
] as const;

export interface ReportThrottle {
  /** True when the event should reach the tracker now. Unlisted keys always pass; listed keys pass once per gap. */
  shouldReport(key: string): boolean;
  /** Events held back since the previous report, as folded into the report that last passed (0 for unlisted keys). */
  suppressedSince(key: string): number;
}

interface KeyState {
  at: number;
  pending: number;
  released: number;
}

export function createReportThrottle(options: { codes: Iterable<string>; gapMs?: number; now?: () => number }): ReportThrottle {
  const codes = new Set(options.codes);
  const gapMs = options.gapMs ?? REPORT_GAP_MS;
  const now = options.now ?? (() => Date.now());
  const states = new Map<string, KeyState>();
  return {
    shouldReport(key) {
      if (!codes.has(key)) return true;
      const at = now();
      const state = states.get(key);
      if (!state) {
        states.set(key, { at, pending: 0, released: 0 });
        return true;
      }
      if (at - state.at < gapMs) {
        state.pending += 1;
        return false;
      }
      state.at = at;
      state.released = state.pending;
      state.pending = 0;
      return true;
    },
    suppressedSince: (key) => states.get(key)?.released ?? 0,
  };
}

const ABORT_ERROR_CODES = new Set(['ECONNRESET', 'ERR_STREAM_PREMATURE_CLOSE']);

/**
 * The client went away mid-request: the request was aborted or destroyed before its body was complete,
 * or the stream failed with a connection-reset error while the body was still incomplete.
 * A complete request never counts, so a real server failure is not mistaken for an abort.
 */
export function isClientAbort(req: Request | undefined, exception: unknown): boolean {
  if (!req || req.complete) return false;
  if (req.aborted || req.destroyed) return true;
  const code = (exception as { code?: unknown } | null | undefined)?.code;
  return typeof code === 'string' && ABORT_ERROR_CODES.has(code);
}
