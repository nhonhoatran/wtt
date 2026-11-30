import { type ArgumentsHost, BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { HttpExceptionFilter, toErrorBody } from './http-exception.filter.js';

describe('toErrorBody retryable database conflicts', () => {
  it.each([
    ['Prisma P2034', { code: 'P2034', message: 'Transaction failed due to a write conflict or a deadlock' }],
    ['wrapped Postgres deadlock', { code: 'P2010', meta: { code: '40P01' }, message: 'Raw query failed' }],
    ['serialization failure', { code: '40001', message: 'could not serialize access' }],
    ['deadlock text only', new Error('deadlock detected')],
  ])('turns %s into 409 CONCURRENT_UPDATE_RETRY', (_label, error) => {
    expect(toErrorBody(error)).toMatchObject({ status: 409, body: { error: { code: 'CONCURRENT_UPDATE_RETRY' } } });
  });

  it('keeps other unknown errors as 500 and HttpExceptions untouched', () => {
    expect(toErrorBody(new Error('boom')).status).toBe(500);
    expect(toErrorBody(new BadRequestException({ code: 'X', message: 'm' }))).toMatchObject({ status: 400, body: { error: { code: 'X' } } });
  });
});

describe('HttpExceptionFilter.catch', () => {
  const capture = () => {
    const res = { headers: {} as Record<string, string>, statusCode: 0, payload: undefined as unknown, set(h: Record<string, string>) { Object.assign(this.headers, h); return this; }, status(code: number) { this.statusCode = code; return this; }, json(body: unknown) { this.payload = body; return this; } };
    const host = { switchToHttp: () => ({ getResponse: () => res }) } as unknown as ArgumentsHost;
    return { res, host };
  };

  it('sets Retry-After on a DB-busy error and answers 503', () => {
    const { res, host } = capture();
    new HttpExceptionFilter().catch(new Error('timeout exceeded when trying to connect'), host);
    expect(res.statusCode).toBe(503);
    expect(res.headers['Retry-After']).toBe('2');
    expect(res.payload).toMatchObject({ error: { code: 'DB_BUSY_RETRY' } });
  });

  it('sets no extra headers for ordinary errors', () => {
    const { res, host } = capture();
    new HttpExceptionFilter().catch(new BadRequestException({ code: 'X', message: 'm' }), host);
    expect(res.statusCode).toBe(400);
    expect(res.headers).toEqual({});
  });
});
