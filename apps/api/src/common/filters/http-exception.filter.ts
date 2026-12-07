import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { safeErrorSummary } from '@kamito/shared';
import { apiErrorReporter } from '../error-tracking/api-error-tracking.js';
import { createReportThrottle, isClientAbort, THROTTLED_REPORT_CODES } from './error-report-throttle.js';
import { mapDbError, type ErrorResult } from './db-error-map.js';

export { DB_BUSY_RETRY_AFTER_SECONDS, isRetryableDbConflict } from './db-error-map.js';

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
    dependants?: Record<string, number>;
    suggestion?: string;
    issues?: unknown[];
    currentVersion?: number;
    pendingSections?: number[];
    pendingGroups?: string[];
    groups?: string[];
    entryIds?: string[];
    withdrawnEntryIds?: string[];
    missingEntryIds?: string[];
    preview?: unknown;
    /** Live point scoring 409s: the current AdminLiveState so the phone resyncs without another GET. */
    state?: unknown;
    /** BEST_PLACED_SHORT: reserved best-placed slots and the entries left to fill them. */
    slots?: number;
    candidates?: number;
    /** IDENTITY_DUPLICATE: code of the profile that already holds the national ID. */
    playerCode?: string;
  };
}

/** Machine-readable details some conflicts carry so the admin UI can react without parsing the message. */
const DETAIL_KEYS = ['currentVersion', 'pendingSections', 'pendingGroups', 'groups', 'entryIds', 'withdrawnEntryIds', 'missingEntryIds', 'dirtySubEvents', 'preview', 'state', 'slots', 'candidates', 'playerCode'] as const;

const STATUS_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'TOO_MANY_REQUESTS',
};

export function toErrorBody(exception: unknown): ErrorResult {
  if (!(exception instanceof HttpException)) {
    return mapDbError(exception) ?? { status: 500, body: { error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } } };
  }
  const status = exception.getStatus();
  const payload = exception.getResponse();
  const custom = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
  const code = typeof custom.code === 'string' ? custom.code : (STATUS_CODES[status] ?? `HTTP_${status}`);
  const message = typeof custom.message === 'string' ? custom.message : exception.message;
  const fields = custom.fields && typeof custom.fields === 'object' ? (custom.fields as Record<string, string>) : undefined;
  const dependants =
    custom.dependants && typeof custom.dependants === 'object' ? (custom.dependants as Record<string, number>) : undefined;
  const suggestion = typeof custom.suggestion === 'string' ? custom.suggestion : undefined;
  const issues = Array.isArray(custom.issues) ? custom.issues : undefined;
  const details = Object.fromEntries(DETAIL_KEYS.filter((key) => custom[key] !== undefined).map((key) => [key, custom[key]]));
  return {
    status,
    body: { error: { code, message, ...(fields && { fields }), ...(dependants && { dependants }), ...(suggestion && { suggestion }), ...(issues && { issues }), ...details } },
  };
}

const reportThrottle = createReportThrottle({ codes: THROTTLED_REPORT_CODES });

/** Route template only (never the URL): ids, slugs and query strings can be personal data. */
function routeTemplate(req: Request | undefined): string | undefined {
  const path = (req?.route as { path?: unknown } | undefined)?.path;
  return typeof path === 'string' ? path : undefined;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const { status, body, headers, logDetail } = toErrorBody(exception);
    const http = host.switchToHttp();
    const req = http.getRequest<Request | undefined>();
    const res = http.getResponse<Response>();
    const failed = status >= HttpStatus.INTERNAL_SERVER_ERROR;
    const aborted = failed && isClientAbort(req, exception);
    const route = routeTemplate(req);
    // An abort is reported under its own throttled key; other 5xx under their error code.
    const reportKey = aborted ? 'CLIENT_ABORTED' : body.error.code;
    const report = failed && reportThrottle.shouldReport(reportKey);
    const suppressed = report ? reportThrottle.suppressedSince(reportKey) : 0;
    const detail = { status, code: body.error.code, ...logDetail, ...(suppressed > 0 && { suppressed }) };
    // A busy database is expected under load and already answered with Retry-After; any other 5xx is a failure.
    if (aborted) this.logger.warn({ msg: 'client aborted request', ...detail, ...(route && { route }) });
    else if (body.error.code === 'DB_BUSY_RETRY') this.logger.warn({ msg: 'database busy', ...detail });
    else if (failed) this.logger.error({ msg: 'request handler failed', ...detail, err: safeErrorSummary(exception) });
    else if (logDetail) this.logger.warn({ msg: 'database error mapped', ...detail });
    if (report) apiErrorReporter.report(exception, route ? { route } : undefined);
    if (aborted && (res.destroyed || res.socket?.destroyed)) return;
    if (headers) res.set(headers);
    res.status(status).json(body);
  }
}
