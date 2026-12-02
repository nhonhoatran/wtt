import { describe, expect, it } from 'vitest';
import { setUmpireBody } from './officials-contract.js';

describe('setUmpireBody', () => {
  it('accepts an id or null (clear)', () => {
    expect(setUmpireBody.parse({ userId: 'u1' })).toEqual({ userId: 'u1' });
    expect(setUmpireBody.parse({ userId: null })).toEqual({ userId: null });
  });

  it('refuses empty or missing userId', () => {
    expect(setUmpireBody.safeParse({ userId: '' }).success).toBe(false);
    expect(setUmpireBody.safeParse({}).success).toBe(false);
  });
});
