import { HttpException, Injectable } from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service.js';
import { CommittedWriteRunner } from '../../common/write/committed-write-runner.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { autoScheduleStale as stale, candidateMatchIds, writeAssignments } from './auto-schedule-apply.js';
import { loadAutoSchedule } from './auto-schedule-data.js';
import { isAutoScheduleWriteConflict } from './auto-schedule-conflict.js';
import type { AutoScheduleApplyBody, AutoSchedulePreviewBody } from './auto-schedule-dtos.js';
import { planAutoSchedule } from './auto-schedule-engine.js';
import { lockScheduleScope } from './schedule-locks.js';
import { loadScheduleTagContext } from './schedule-tag-context.js';
import { SCHEDULE_TX_TIMEOUT_MS } from './schedule-tx.js';
import { concurrentScheduleRetry } from './scheduling-errors.js';

@Injectable()
export class AutoScheduleService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly committed: CommittedWriteRunner) {}

  async preview(eventId: string, body: AutoSchedulePreviewBody) {
    const input = await loadAutoSchedule(this.prisma, eventId, body.sessionIds);
    return { data: { ...planAutoSchedule(input.matches, input.sessions, input.minRest, input.cap), fingerprint: input.fingerprint, timeZone: input.timeZone, minRestMinutes: input.minRest } };
  }

  /**
   * Two different 409s, on purpose. AUTO_SCHEDULE_STALE: the data the preview was built from changed (fingerprint, a candidate
   * no longer writable); the operator must recompute the preview. CONCURRENT_UPDATE_RETRY: the database refused this write
   * (deadlock, serialization or write conflict) without saying the preview is wrong; the same request may be retried.
   */
  async apply(eventId: string, body: AutoScheduleApplyBody) {
    try {
      return await this.committed.run(async (tx) => {
        // READ COMMITTED, locks first: SubEvent -> Session (candidate Match rows through the UPDATE). Every lock-taking writer
        // (manual schedule, start, confirm, draw edits) is then either finished or blocked before the snapshot below is
        // read, so a change that raced the lock wait shows up as a fingerprint mismatch (STALE). The UPDATE guard is the backstop.
        await lockScheduleScope(tx, { sessionIds: body.sessionIds, matchIds: await candidateMatchIds(tx, eventId) });
        const input = await loadAutoSchedule(tx, eventId, body.sessionIds).catch((error: unknown) => {
          if (error instanceof HttpException && [404, 422].includes(error.getStatus())) throw stale();
          throw error;
        });
        if (input.fingerprint !== body.expectedFingerprint) throw stale();
        const proposed = planAutoSchedule(input.matches, input.sessions, input.minRest, input.cap);
        await writeAssignments(tx, proposed.assignments);
        await this.audit.recordMany(
          proposed.assignments.map((a) => ({ action: 'match.schedule', entity: 'Match', entityId: a.matchId, before: { sessionId: null }, after: { ...a, automatic: true } })),
          tx,
        );
        const matchNos = proposed.assignments.map((a) => a.matchNo);
        return {
          data: proposed,
          ...(matchNos.length > 0 && { tags: async () => CACHE_TAGS['schedule.update'](await loadScheduleTagContext(this.prisma, eventId, matchNos)) }),
        };
      }, { timeout: SCHEDULE_TX_TIMEOUT_MS });
    } catch (error) {
      if (isAutoScheduleWriteConflict(error)) throw concurrentScheduleRetry();
      throw error;
    }
  }
}
