import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { CommittedWriteRunner } from '../../common/write/committed-write-runner.js';
import { autoScheduleStale } from './auto-schedule-apply.js';
import { AutoScheduleService } from './auto-schedule.service.js';

const failingRunner = (error: unknown) => ({ run: () => Promise.reject(error) }) as unknown as CommittedWriteRunner;
const apply = (error: unknown) =>
  new AutoScheduleService({} as never, {} as never, failingRunner(error)).apply('event', { sessionIds: ['s'], expectedFingerprint: 'f' });
const codeOf = async (promise: Promise<unknown>) => {
  const error = (await promise.then(() => null, (e: unknown) => e)) as ConflictException;
  expect(error).toBeInstanceOf(ConflictException);
  return (error.getResponse() as { code: string }).code;
};

describe('auto-schedule apply error mapping', () => {
  it('a stale preview (fingerprint, missing candidate, mismatched update count) stays AUTO_SCHEDULE_STALE: recompute the preview', async () => {
    expect(await codeOf(apply(autoScheduleStale()))).toBe('AUTO_SCHEDULE_STALE');
  });

  it.each([
    ['serialization failure', { code: 'P2034' }],
    ['deadlock through the adapter', { code: 'P2010', meta: { driverAdapterError: { cause: { originalCode: '40P01' } } } }],
    ['write conflict through the adapter', { code: 'P2010', meta: { driverAdapterError: { cause: { kind: 'TransactionWriteConflict', originalCode: '40001' } } } }],
  ])('a database %s is CONCURRENT_UPDATE_RETRY: retry the same write, the preview is not known to be stale', async (_label, error) => {
    expect(await codeOf(apply(error))).toBe('CONCURRENT_UPDATE_RETRY');
  });

  it('keeps unrelated errors visible', async () => {
    const boom = new Error('boom');
    await expect(apply(boom)).rejects.toBe(boom);
  });
});
