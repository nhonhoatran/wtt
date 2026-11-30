import { describe, expect, it } from 'vitest';
import { isBackgroundRead } from './background-request.js';

const req = (method: string, value?: string | string[]) => ({ method, headers: value === undefined ? {} : { 'x-kamito-background': value } });

describe('isBackgroundRead', () => {
  it('is true for GET and HEAD carrying the marker 1', () => {
    expect(isBackgroundRead(req('GET', '1'))).toBe(true);
    expect(isBackgroundRead(req('HEAD', '1'))).toBe(true);
  });

  it('is false for writes, a missing marker, other values and repeated headers', () => {
    expect(isBackgroundRead(req('POST', '1'))).toBe(false);
    expect(isBackgroundRead(req('PATCH', '1'))).toBe(false);
    expect(isBackgroundRead(req('GET'))).toBe(false);
    expect(isBackgroundRead(req('GET', 'true'))).toBe(false);
    expect(isBackgroundRead(req('GET', ['1', '1']))).toBe(false);
  });
});
