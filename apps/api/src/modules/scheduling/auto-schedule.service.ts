import { HttpException, Injectable } from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { RevalidationEnqueueService } from '../revalidation/revalidation-enqueue.service.js';
import { autoScheduleStale as stale, candidateMatchIds, writeAssignments } from './auto-schedule-apply.js';
import { loadAutoSchedule } from './auto-schedule-data.js';
import { isAutoScheduleWriteConflict } from './auto-schedule-conflict.js';
import type { AutoScheduleApplyBody, AutoSchedulePreviewBody } from './auto-schedule-dtos.js';
import { planAutoSchedule } from './auto-schedule-engine.js';
import { lockScheduleScope } from './schedule-locks.js';
import { loadScheduleTagContext } from './schedule-tag-context.js';
import { SCHEDULE_TX_TIMEOUT_MS } from './schedule-tx.js';

@Injectable()
export class AutoScheduleService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly revalidation: RevalidationEnqueueService) {}

  async preview(eventId: string, body: AutoSchedulePreviewBody) {
    const input = await loadAutoSchedule(this.prisma, eventId, body.sessionIds);
    return { data: { ...planAutoSchedule(input.matches, input.sessions, input.minRest, input.cap), fingerprint: input.fingerprint, timeZone: input.timeZone, minRestMinutes: input.minRest } };
  }

  async apply(eventId: string, body: AutoScheduleApplyBody) {
    let plan;
    try {
      plan = await this.prisma.$transaction(async (tx) => {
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
        return proposed;
      }, { timeout: SCHEDULE_TX_TIMEOUT_MS });
    } catch (error) {
      if (isAutoScheduleWriteConflict(error)) throw stale();
      throw error;
    }
    const warnings = plan.assignments.length ? await this.revalidation.enqueue(async () => CACHE_TAGS['schedule.update'](await loadScheduleTagContext(this.prisma, eventId, plan.assignments.map((a) => a.matchNo)))) : [];
    return { data: plan, ...(warnings.length > 0 && { warnings }) };
  }
}
