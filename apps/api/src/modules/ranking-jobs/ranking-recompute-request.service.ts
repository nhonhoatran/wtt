import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service.js';
import { CommittedWriteRunner } from '../../common/write/committed-write-runner.js';

export type RecomputeTarget = { subEventId: string } | { eventTypeId: string };

/**
 * Admin-triggered recompute: the dirty mark and audit commit together, the enqueue follows after commit in the runner.
 * Lives in RankingRecomputeModule, not RankingJobsModule: the runner's module imports RankingJobsModule, so a provider there
 * that injects the runner would be a module cycle.
 */
@Injectable()
export class RankingRecomputeRequestService {
  constructor(
    private readonly committed: CommittedWriteRunner,
    private readonly audit: AuditService,
  ) {}

  request(target: RecomputeTarget) {
    const bySubEvent = 'subEventId' in target;
    return this.committed.run(
      async (tx) => {
        const found = await tx.subEvent.findMany({
          where: bySubEvent
            ? { id: target.subEventId }
            : { event: { eventTypeId: target.eventTypeId }, OR: [{ rankingListId: { not: null } }, { rankingPoints: { some: { source: 'AUTO' } } }] },
          select: { id: true },
        });
        if (bySubEvent && !found.length) throw new NotFoundException({ code: 'SUB_EVENT_NOT_FOUND', message: 'Không tìm thấy nội dung thi đấu' });
        const ids = [...new Set(found.map((row) => row.id))].sort();
        await this.audit.record(
          {
            action: 'ranking.recompute',
            entity: bySubEvent ? 'SubEvent' : 'EventType',
            entityId: bySubEvent ? target.subEventId : target.eventTypeId,
            after: { subEvents: ids.length },
          },
          tx,
        );
        return { data: { subEventIds: ids }, rankingSubEventIds: ids };
      },
      { timeout: 30_000 },
    );
  }
}
