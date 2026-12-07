import { Injectable } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import type { SetMatchDurationBody } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { isUuid } from '../../common/crud/prisma-list-query.js';
import { CommittedWriteRunner } from '../../common/write/committed-write-runner.js';
import { resolveMatchPeople } from '../matches/match-people.js';
import { MATCH_DETAIL_INCLUDE, toMatchDetail } from '../matches/match-result-view.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { ScheduleConflictService } from './schedule-conflict.service.js';
import { lockScheduleScope } from './schedule-locks.js';
import { loadScheduleTagContext } from './schedule-tag-context.js';
import { SCHEDULE_TX_TIMEOUT_MS } from './schedule-tx.js';
import { matchNotSchedulable, scheduleMatchNotFound, scheduleVersionConflict } from './scheduling-errors.js';
import { recomputeSessionTimes } from './session-timeline.js';

type Tx = Prisma.TransactionClient;

/**
 * Per-match planning duration (`Match.estimatedMinutesOverride`): replaces the format estimate through `matchDurationMinutes`,
 * so the timeline, auto-schedule and conflicts agree. Locks and versions like `SchedulingService.schedule` (scheduleVersion only,
 * result entry is unaffected); the later matches of the table get new published times through `recomputeSessionTimes`.
 */
@Injectable()
export class MatchDurationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly conflicts: ScheduleConflictService,
    private readonly committed: CommittedWriteRunner,
  ) {}

  set(matchId: string, body: SetMatchDurationBody) {
    if (!isUuid(matchId)) throw scheduleMatchNotFound();
    return this.committed.run(
      async (tx) => {
        const { eventId, matchNos } = await this.apply(tx, matchId, body);
        const row = await tx.match.findUniqueOrThrow({ where: { id: matchId }, include: MATCH_DETAIL_INCLUDE });
        const conflicts = (await this.conflicts.forEvent(eventId, tx)).get(matchId) ?? [];
        const people = await resolveMatchPeople(tx, [row], { names: true });
        return {
          data: { ...toMatchDetail(row, people.get(matchId)!), conflicts },
          ...(matchNos.length > 0 && { tags: async () => CACHE_TAGS['match.duration'](await loadScheduleTagContext(this.prisma, eventId, matchNos)) }),
        };
      },
      { timeout: SCHEDULE_TX_TIMEOUT_MS },
    );
  }

  private async apply(tx: Tx, matchId: string, body: SetMatchDurationBody): Promise<{ eventId: string; matchNos: number[] }> {
    const probe = await tx.match.findUnique({ where: { id: matchId }, select: { eventId: true, sessionId: true, drawId: true } });
    if (!probe) throw scheduleMatchNotFound();
    await lockScheduleScope(tx, { sessionIds: probe.sessionId ? [probe.sessionId] : [], matchIds: [matchId], drawId: probe.drawId });
    await tx.$queryRaw`SELECT "id" FROM "Match" WHERE "id" = ${matchId} FOR UPDATE`;
    const match = await tx.match.findUnique({
      where: { id: matchId },
      select: { matchNo: true, status: true, resultType: true, isVoided: true, draw: { select: { status: true } }, sessionId: true, scheduleVersion: true, estimatedMinutesOverride: true },
    });
    if (!match) throw scheduleMatchNotFound();
    if (match.scheduleVersion !== body.expectedScheduleVersion || match.sessionId !== probe.sessionId) throw scheduleVersionConflict(match.scheduleVersion);
    if (match.status !== 'SCHEDULED') throw matchNotSchedulable('Chỉ đổi được thời lượng của trận chưa đấu');
    if (match.draw.status !== 'PUBLISHED' || match.isVoided || match.resultType === 'BYE' || match.resultType === 'WALKOVER') throw matchNotSchedulable('Trận này không có thời lượng riêng');
    if (match.estimatedMinutesOverride === body.minutes) return { eventId: probe.eventId, matchNos: [] };

    await tx.match.update({ where: { id: matchId }, data: { estimatedMinutesOverride: body.minutes, scheduleVersion: { increment: 1 } } });
    const retimed = match.sessionId ? await recomputeSessionTimes(tx, match.sessionId) : [];
    await this.audit.record(
      { action: 'match.duration.set', entity: 'Match', entityId: matchId, before: { minutes: match.estimatedMinutesOverride }, after: { minutes: body.minutes } },
      tx,
    );
    return { eventId: probe.eventId, matchNos: [...new Set([match.matchNo, ...retimed])] };
  }
}
