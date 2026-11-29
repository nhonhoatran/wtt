import type { ExecutionContext } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicAuth } from './public-auth-instance.js';
import { PublicSessionGuard } from './public-session.guard.js';

function guardWith(getSession: () => Promise<unknown>) {
  return new PublicSessionGuard({ api: { getSession } } as unknown as PublicAuth);
}

const context = { switchToHttp: () => ({ getRequest: () => ({ headers: {} }) }) } as unknown as ExecutionContext;

describe('PublicSessionGuard', () => {
  afterEach(() => vi.restoreAllMocks());

  it('answers 503 (not 401) when the session lookup itself fails', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await expect(guardWith(async () => { throw new Error('db down'); }).canActivate(context)).rejects.toMatchObject({ status: 503 });
  });

  it('answers 401 for a missing or unverified session and accepts a verified one', async () => {
    await expect(guardWith(async () => null).canActivate(context)).rejects.toMatchObject({ status: 401 });
    const unverified = { user: { id: 'u', emailVerified: false }, session: { id: 's' } };
    await expect(guardWith(async () => unverified).canActivate(context)).rejects.toMatchObject({ status: 401 });
    const verified = { user: { id: 'u', emailVerified: true }, session: { id: 's' } };
    await expect(guardWith(async () => verified).canActivate(context)).resolves.toBe(true);
  });
});
