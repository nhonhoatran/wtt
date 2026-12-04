import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { mapDbError } from '../../common/filters/db-error-map.js';
import type { CommittedWriteRunner } from '../../common/write/committed-write-runner.js';
import { autoScheduleStale } from './auto-schedule-apply.js';
import { AutoScheduleService } from './auto-schedule.service.js';

const failingRunner = (error: unknown) => ({ run: () => Promise.reject(error) }) as unknown as CommittedWriteRunner;
const apply = (error: unknown) =>
  new AutoScheduleService({} as never, {} as never, failingRunner(error)).apply('event', { sessionIds: ['s'], expectedFingerprint: 'f' });

describe('auto-schedule apply error codes', () => {
  it('a stale preview (fingerprint, missing candidate, mismatched update count) is AUTO_SCHEDULE_STALE: recompute the preview', async () => {
    const error = (await apply(autoScheduleStale()).then(() => null, (e: unknown) => e)) as ConflictException;
    expect(error).toBeInstanceOf(ConflictException);
    expect((error.getResponse() as { code: string }).code).toBe('AUTO_SCHEDULE_STALE');
  });

  it.each([
    ['serialization failure', { code: 'P2034' }],
    ['deadlock through the adapter', { code: 'P2010', meta: { driverAdapterError: { cause: { originalCode: '40P01' } } } }],
    ['write conflict through the adapter', { code: 'P2010', meta: { driverAdapterError: { cause: { kind: 'TransactionWriteConflict', originalCode: '40001' } } } }],
  ])('a database %s is not turned into STALE: it reaches the global filter, which answers CONCURRENT_UPDATE_RETRY and logs the SQLSTATE', async (_label, dbError) => {
    await expect(apply(dbError)).rejects.toBe(dbError);
    expect(mapDbError(dbError)).toMatchObject({ status: 409, body: { error: { code: 'CONCURRENT_UPDATE_RETRY' } } });
  });
});
