import type { ApiErrorBody } from './http-exception.filter.js';

/** Seconds a client should wait before retrying a request the database was too busy to serve. */
export const DB_BUSY_RETRY_AFTER_SECONDS = 2;

const DEADLOCK_OR_SERIALIZATION = new Set(['40P01', '40001']);
const DB_BUSY_PRISMA_CODES = new Set(['P2028', 'P2024', 'P2037']);
// too_many_connections, cannot_connect_now
const DB_BUSY_SQLSTATES = new Set(['53300', '57P03']);
const POOL_TIMEOUT_MESSAGE = /timeout exceeded when trying to connect|Connection terminated due to connection timeout/i;
const SQLSTATE = /^[0-9A-Z]{5}$/;
const PRISMA_CODE = /^P\d{4}$/;

interface DbErrorShape {
  code?: unknown;
  message?: unknown;
  meta?: { code?: unknown; driverAdapterError?: { cause?: { originalCode?: unknown } } };
}

/** A status, body and optional response headers; logDetail (codes only) is set for mapped database errors. */
export interface ErrorResult {
  status: number;
  body: ApiErrorBody;
  headers?: Record<string, string>;
  /** Prisma code and/or SQLSTATE, the only error detail that is safe to log. */
  logDetail?: { prismaCode?: string; sqlState?: string };
}

const asString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

/** Postgres SQLSTATE, wherever Prisma 7's pg adapter put it (driver cause, meta.code or a bare pg error code). */
export function sqlStateOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const { code, meta } = error as DbErrorShape;
  const bare = asString(code);
  const candidates = [asString(meta?.driverAdapterError?.cause?.originalCode), asString(meta?.code), bare && !PRISMA_CODE.test(bare) ? bare : undefined];
  // Only a well-formed SQLSTATE is ever returned, so it is safe to log.
  return candidates.find((value): value is string => value !== undefined && SQLSTATE.test(value));
}

const prismaCodeOf = (error: unknown): string | undefined => {
  const code = typeof error === 'object' && error !== null ? asString((error as DbErrorShape).code) : undefined;
  return code && PRISMA_CODE.test(code) ? code : undefined;
};

/** Prisma P2034 (write conflict / deadlock) or Postgres deadlock / serialization failure, however Prisma wrapped it. */
export function isRetryableDbConflict(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  if (prismaCodeOf(error) === 'P2034') return true;
  const state = sqlStateOf(error);
  if (state && DEADLOCK_OR_SERIALIZATION.has(state)) return true;
  const message = (error as DbErrorShape).message;
  return typeof message === 'string' && /deadlock detected/i.test(message);
}

const errorBody = (code: string, message: string): ApiErrorBody => ({ error: { code, message } });

const PRISMA_STATUS: Record<string, { status: number; code: string; message: string }> = {
  P2025: { status: 404, code: 'NOT_FOUND', message: 'Không tìm thấy dữ liệu' },
  P2003: { status: 409, code: 'IN_USE', message: 'Dữ liệu liên quan đã thay đổi hoặc đang được dùng. Tải lại rồi thử lại' },
  P2002: { status: 409, code: 'DUPLICATE', message: 'Dữ liệu này đã tồn tại' },
};

/** Maps database failures nobody handled locally to retryable 409/503 or a Prisma-code status; null = not a known DB error. */
export function mapDbError(error: unknown): ErrorResult | null {
  if (typeof error !== 'object' || error === null) return null;
  const prismaCode = prismaCodeOf(error);
  const sqlState = sqlStateOf(error);
  const logDetail = { ...(prismaCode && { prismaCode }), ...(sqlState && { sqlState }) };

  if (isRetryableDbConflict(error)) {
    return { status: 409, body: errorBody('CONCURRENT_UPDATE_RETRY', 'Có thao tác khác đang ghi cùng lúc. Thử lại sau giây lát'), logDetail };
  }
  if (sqlState === '55P03') {
    return { status: 409, body: errorBody('CONCURRENT_UPDATE_RETRY', 'Dữ liệu đang được thao tác khác giữ. Thử lại sau giây lát'), logDetail };
  }
  if (sqlState === '57014') {
    return { status: 409, body: errorBody('CONCURRENT_UPDATE_RETRY', 'Truy vấn quá chậm hoặc đã bị hủy. Thử lại sau giây lát'), logDetail };
  }
  const message = (error as DbErrorShape).message;
  if ((prismaCode && DB_BUSY_PRISMA_CODES.has(prismaCode)) || (sqlState && DB_BUSY_SQLSTATES.has(sqlState)) || (typeof message === 'string' && POOL_TIMEOUT_MESSAGE.test(message))) {
    return {
      status: 503,
      body: errorBody('DB_BUSY_RETRY', 'Hệ thống đang bận. Thử lại sau vài giây'),
      headers: { 'Retry-After': String(DB_BUSY_RETRY_AFTER_SECONDS) },
      logDetail,
    };
  }
  const byPrismaCode = prismaCode ? PRISMA_STATUS[prismaCode] : undefined;
  if (byPrismaCode) return { status: byPrismaCode.status, body: errorBody(byPrismaCode.code, byPrismaCode.message), logDetail };
  return null;
}
