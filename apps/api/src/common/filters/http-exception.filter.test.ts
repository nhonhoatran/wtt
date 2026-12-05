import { type ArgumentsHost, BadRequestException, ConflictException, Logger, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiErrorReporter } from '../error-tracking/api-error-tracking.js';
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
  const capture = (req: object = {}) => {
    const res = { headers: {} as Record<string, string>, statusCode: 0, payload: undefined as unknown, set(h: Record<string, string>) { Object.assign(this.headers, h); return this; }, destroyed: false, socket: undefined as { destroyed: boolean } | undefined, status(code: number) { this.statusCode = code; return this; }, json(body: unknown) { this.payload = body; return this; } };
    const host = { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) } as unknown as ArgumentsHost;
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

describe('toErrorBody machine details', () => {
  it('keeps BEST_PLACED_SHORT slots and candidates (including 0) in the body', () => {
    const error = new ConflictException({ code: 'BEST_PLACED_SHORT', message: 'm', slots: 3, candidates: 0 });
    expect(toErrorBody(error).body.error).toMatchObject({ code: 'BEST_PLACED_SHORT', slots: 3, candidates: 0 });
  });

  it('keeps the failing groups of a placement refusal', () => {
    const error = new UnprocessableEntityException({ code: 'CANNOT_PLACE_GROUPS', message: 'm', groups: ['A', 'C'] });
    expect(toErrorBody(error).body.error).toMatchObject({ groups: ['A', 'C'] });
  });
});

describe('HttpExceptionFilter report throttling and client aborts', () => {
  // The throttle is module state (earlier tests used the real clock): each test runs 10 minutes later on a fake clock, so no test sees another's window.
  let clock = Date.parse('2035-01-01T00:00:00Z');
  const report = vi.spyOn(apiErrorReporter, 'report').mockImplementation(() => undefined);
  const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  const capture = (req: object = {}) => {
    const res = { headers: {} as Record<string, string>, statusCode: 0, payload: undefined as unknown, destroyed: false, socket: undefined as { destroyed: boolean } | undefined, set(h: Record<string, string>) { Object.assign(this.headers, h); return this; }, status(code: number) { this.statusCode = code; return this; }, json(body: unknown) { this.payload = body; return this; } };
    return { res, host: { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) } as unknown as ArgumentsHost };
  };
  const filter = new HttpExceptionFilter();
  const unavailable = (code: string) => new ServiceUnavailableException({ code, message: code });

  beforeEach(() => {
    clock += 600_000;
    vi.useFakeTimers();
    vi.setSystemTime(clock);
    report.mockClear();
    warn.mockClear();
    error.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it('reports DB_BUSY_RETRY once per minute, keeps 503, Retry-After and the warn log', () => {
    for (let i = 0; i < 3; i += 1) {
      const { res, host } = capture();
      filter.catch(new Error('timeout exceeded when trying to connect'), host);
      expect(res.statusCode).toBe(503);
      expect(res.headers['Retry-After']).toBe('2');
    }
    expect(report).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(3);
    expect(warn.mock.calls[0]?.[0]).toMatchObject({ msg: 'database busy' });
    expect(error).not.toHaveBeenCalled();
    vi.setSystemTime(clock + 60_000);
    filter.catch(new Error('timeout exceeded when trying to connect'), capture().host);
    expect(report).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[3]?.[0]).toMatchObject({ suppressed: 2 });
  });

  it.each(['QUEUE_UNAVAILABLE', 'SERVICE_UNAVAILABLE', 'RECEIPT_UPLOAD_UNAVAILABLE', 'QUEUES_UNAVAILABLE'])('reports %s once per window with the status unchanged', (code) => {
    const results = [0, 1].map(() => {
      const { res, host } = capture();
      filter.catch(unavailable(code), host);
      return res;
    });
    expect(results.map((r) => r.statusCode)).toEqual([503, 503]);
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('reports an ordinary 500 every time', () => {
    filter.catch(new Error('boom'), capture().host);
    filter.catch(new Error('boom'), capture().host);
    expect(report).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledTimes(2);
  });

  it('never reports 4xx', () => {
    filter.catch(new BadRequestException({ code: 'X', message: 'm' }), capture().host);
    expect(report).not.toHaveBeenCalled();
  });

  it('logs an aborted upload as a warn, reports CLIENT_ABORTED once per window and keeps the status', () => {
    const req = { aborted: true, complete: false, route: { path: '/registrations/:id/receipt' } };
    const first = capture(req);
    filter.catch(new Error('request aborted'), first.host);
    const second = capture(req);
    filter.catch(new Error('request aborted'), second.host);
    expect(first.res.statusCode).toBe(500);
    expect(second.res.statusCode).toBe(500);
    expect(error).not.toHaveBeenCalled();
    expect(warn.mock.calls[0]?.[0]).toMatchObject({ msg: 'client aborted request', route: '/registrations/:id/receipt' });
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]?.[1]).toEqual({ route: '/registrations/:id/receipt' });
  });

  it('skips the body when the socket of an aborted request is already destroyed', () => {
    const { res, host } = capture({ destroyed: true, complete: false });
    res.socket = { destroyed: true };
    filter.catch(Object.assign(new Error('reset'), { code: 'ECONNRESET' }), host);
    expect(res.statusCode).toBe(0);
    expect(res.payload).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('treats a reset on a complete request as an ordinary failure', () => {
    const { res, host } = capture({ complete: true });
    filter.catch(Object.assign(new Error('reset'), { code: 'ECONNRESET' }), host);
    expect(error).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(500);
  });
});
