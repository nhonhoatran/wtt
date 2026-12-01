import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@kamito/db';
import { describe, expect, it } from 'vitest';
import { DB_BUSY_RETRY_AFTER_SECONDS, isRetryableDbConflict, mapDbError, sqlStateOf } from './db-error-map.js';
import { toErrorBody } from './http-exception.filter.js';

const prismaError = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError(`prisma ${code}`, { code, clientVersion: 'test', meta });
const withCause = (originalCode: string) => ({ driverAdapterError: { cause: { originalCode } } });

describe('mapDbError', () => {
  it.each([
    ['P2028 expired/unstartable transaction', prismaError('P2028', { operation: 'start', timeout: 100, timeTaken: 150 })],
    ['P2024 pool timeout', prismaError('P2024')],
    ['pg pool connect timeout (plain Error)', new Error('timeout exceeded when trying to connect')],
    ['pg pool new-connection timeout', new Error('Connection terminated due to connection timeout')],
    ['P2037 too many connections', prismaError('P2037')],
    ['raw 53300 too many connections', prismaError('P2010', withCause('53300'))],
    ['raw 57P03 cannot connect now', prismaError('P2010', withCause('57P03'))],
    ['statement timeout P2010/57014 (a slow query is not a write conflict)', prismaError('P2010', withCause('57014'))],
  ])('%s -> 503 DB_BUSY_RETRY with Retry-After', (_label, error) => {
    expect(mapDbError(error)).toMatchObject({
      status: 503,
      body: { error: { code: 'DB_BUSY_RETRY' } },
      headers: { 'Retry-After': String(DB_BUSY_RETRY_AFTER_SECONDS) },
    });
    expect(DB_BUSY_RETRY_AFTER_SECONDS).toBe(2);
  });

  it.each([
    ['raw lock timeout P2010/55P03', prismaError('P2010', withCause('55P03')), 'Dữ liệu đang được thao tác khác giữ'],
    ['model write lock timeout P2039/55P03', prismaError('P2039', withCause('55P03')), 'Dữ liệu đang được thao tác khác giữ'],
    ['serialization failure P2010/40001', prismaError('P2010', withCause('40001')), 'Có thao tác khác đang ghi cùng lúc'],
    ['deadlock P2010/40P01', prismaError('P2010', withCause('40P01')), 'Có thao tác khác đang ghi cùng lúc'],
    ['P2034', prismaError('P2034'), 'Có thao tác khác đang ghi cùng lúc'],
    ['bare pg serialization code', Object.assign(new Error('could not serialize access'), { code: '40001' }), 'Có thao tác khác đang ghi cùng lúc'],
    ['deadlock text only', new Error('deadlock detected'), 'Có thao tác khác đang ghi cùng lúc'],
  ])('%s -> 409 CONCURRENT_UPDATE_RETRY', (_label, error, messagePrefix) => {
    const mapped = mapDbError(error);
    expect(mapped).toMatchObject({ status: 409, body: { error: { code: 'CONCURRENT_UPDATE_RETRY' } } });
    expect(mapped?.body.error.message).toContain(messagePrefix);
    expect(mapped?.headers).toBeUndefined();
  });

  it.each([
    ['P2025', 404, 'NOT_FOUND'],
    ['P2003', 409, 'IN_USE'],
    ['P2002', 409, 'DUPLICATE'],
  ])('maps Prisma %s -> %i %s', (code, status, errorCode) => {
    expect(mapDbError(prismaError(code, { target: ['secret_column'] }))).toMatchObject({ status, body: { error: { code: errorCode } } });
  });

  it('never leaks SQL, table names or values in the body or log detail', () => {
    const mapped = mapDbError(prismaError('P2002', { modelName: 'Player', target: ['email'] }));
    expect(JSON.stringify(mapped)).not.toMatch(/Player|email|prisma P2002/);
  });

  it('returns null for unknown errors and non-objects', () => {
    expect(mapDbError(new Error('boom'))).toBeNull();
    expect(mapDbError(prismaError('P2021'))).toBeNull();
    expect(mapDbError('timeout exceeded when trying to connect')).toBeNull();
    expect(mapDbError(undefined)).toBeNull();
  });

  it('exposes only codes in logDetail', () => {
    expect(mapDbError(prismaError('P2010', withCause('55P03')))?.logDetail).toEqual({ prismaCode: 'P2010', sqlState: '55P03' });
  });
});

describe('sqlStateOf / isRetryableDbConflict', () => {
  it('reads the SQLSTATE from cause, meta.code or a bare code, but never a Prisma code', () => {
    expect(sqlStateOf(prismaError('P2010', withCause('55P03')))).toBe('55P03');
    expect(sqlStateOf({ code: 'P2010', meta: { code: '40P01' } })).toBe('40P01');
    expect(sqlStateOf({ code: '40001' })).toBe('40001');
    expect(sqlStateOf(prismaError('P2034'))).toBeUndefined();
    expect(sqlStateOf(null)).toBeUndefined();
    expect(sqlStateOf(prismaError('P2010', withCause('select * from users')))).toBeUndefined();
  });

  it('keeps P2034 and 40P01/40001 retryable and lock timeouts out of the retry-immediately set', () => {
    expect(isRetryableDbConflict(prismaError('P2034'))).toBe(true);
    expect(isRetryableDbConflict(prismaError('P2010', withCause('40001')))).toBe(true);
    expect(isRetryableDbConflict(prismaError('P2010', withCause('55P03')))).toBe(false);
  });
});

describe('toErrorBody delegation', () => {
  it('passes HttpExceptions through untouched and turns plain errors into 500', () => {
    expect(toErrorBody(new BadRequestException({ code: 'X', message: 'm' }))).toMatchObject({ status: 400, body: { error: { code: 'X' } } });
    expect(toErrorBody(new Error('boom'))).toMatchObject({ status: 500, body: { error: { code: 'INTERNAL_ERROR' } } });
  });
});
