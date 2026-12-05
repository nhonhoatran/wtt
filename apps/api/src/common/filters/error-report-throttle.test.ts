import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { createReportThrottle, isClientAbort } from './error-report-throttle.js';

describe('createReportThrottle', () => {
  const setup = () => {
    let t = 1_000_000;
    const throttle = createReportThrottle({ codes: ['A', 'B'], gapMs: 60_000, now: () => t });
    return { throttle, advance: (ms: number) => void (t += ms) };
  };

  it('passes the first report, holds repeats inside the gap and counts them', () => {
    const { throttle, advance } = setup();
    expect(throttle.shouldReport('A')).toBe(true);
    advance(1_000);
    expect(throttle.shouldReport('A')).toBe(false);
    advance(58_999);
    expect(throttle.shouldReport('A')).toBe(false);
    expect(throttle.suppressedSince('A')).toBe(0);
  });

  it('passes again at the gap and reports how many were held back', () => {
    const { throttle, advance } = setup();
    throttle.shouldReport('A');
    advance(10);
    throttle.shouldReport('A');
    throttle.shouldReport('A');
    advance(59_990);
    expect(throttle.shouldReport('A')).toBe(true);
    expect(throttle.suppressedSince('A')).toBe(2);
    advance(60_000);
    expect(throttle.shouldReport('A')).toBe(true);
    expect(throttle.suppressedSince('A')).toBe(0);
  });

  it('keeps keys independent', () => {
    const { throttle } = setup();
    expect(throttle.shouldReport('A')).toBe(true);
    expect(throttle.shouldReport('B')).toBe(true);
    expect(throttle.shouldReport('A')).toBe(false);
    expect(throttle.shouldReport('B')).toBe(false);
  });

  it('never throttles keys that are not listed', () => {
    const { throttle } = setup();
    for (let i = 0; i < 5; i += 1) expect(throttle.shouldReport('OTHER')).toBe(true);
    expect(throttle.suppressedSince('OTHER')).toBe(0);
  });
});

describe('isClientAbort', () => {
  const req = (over: Partial<Request>) => over as Request;
  it('detects an aborted or destroyed incomplete request', () => {
    expect(isClientAbort(req({ aborted: true, complete: false }), new Error('x'))).toBe(true);
    expect(isClientAbort(req({ destroyed: true, complete: false }), new Error('x'))).toBe(true);
  });
  it('detects a reset stream error while the body is incomplete', () => {
    expect(isClientAbort(req({ complete: false }), Object.assign(new Error('x'), { code: 'ECONNRESET' }))).toBe(true);
    expect(isClientAbort(req({ complete: false }), Object.assign(new Error('x'), { code: 'ERR_STREAM_PREMATURE_CLOSE' }))).toBe(true);
  });
  it('ignores complete requests, plain errors and a missing request', () => {
    expect(isClientAbort(req({ complete: true, aborted: true }), Object.assign(new Error('x'), { code: 'ECONNRESET' }))).toBe(false);
    expect(isClientAbort(req({ complete: false }), new Error('boom'))).toBe(false);
    expect(isClientAbort(undefined, new Error('boom'))).toBe(false);
  });
});
