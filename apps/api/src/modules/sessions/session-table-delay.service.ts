import { Injectable, NotFoundException } from '@nestjs/common';
import type { SetTableDelayBody } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { isUuid } from '../../common/crud/prisma-list-query.js';
import { CommittedWriteRunner } from '../../common/write/committed-write-runner.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { lockSessionsInOrder } from '../scheduling/schedule-locks.js';
import { loadScheduleTagContext } from '../scheduling/schedule-tag-context.js';

const tableNotInSession = () => new NotFoundException({ code: 'SESSION_TABLE_NOT_FOUND', message: 'Bàn không thuộc buổi thi đấu này' });

/**
 * Desk fallback for umpires who do not use the app: "trễ +N phút" per table and session. It only shifts the display-only
 * forecast; `Match.scheduledAt` is never touched and no schedule lock is needed (one row, last write wins).
 */
@Injectable()
export class SessionTableDelayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly committed: CommittedWriteRunner,
  ) {}

  set(eventId: string, sessionId: string, tableId: string, body: SetTableDelayBody) {
    if (![eventId, sessionId, tableId].every(isUuid)) throw tableNotInSession();
    return this.committed.run(async (tx) => {
      await lockSessionsInOrder(tx, [sessionId]);
      const row = await tx.eventSessionTable.findFirst({ where: { sessionId, tableId, session: { eventId } }, select: { delayMinutes: true } });
      if (!row) throw tableNotInSession();
      const changed = row.delayMinutes !== body.delayMinutes;
      if (changed) {
        await tx.eventSessionTable.update({ where: { sessionId_tableId: { sessionId, tableId } }, data: { delayMinutes: body.delayMinutes } });
        await this.audit.record(
          { action: 'session.table.delay.set', entity: 'EventSession', entityId: sessionId, before: { tableId, delayMinutes: row.delayMinutes }, after: { tableId, delayMinutes: body.delayMinutes } },
          tx,
        );
      }
      const matches = changed ? await tx.match.findMany({ where: { sessionId, tableId, isVoided: false, status: { not: 'OFFICIAL' } }, select: { matchNo: true } }) : [];
      const matchNos = matches.map((m) => m.matchNo);
      return {
        data: { sessionId, tableId, delayMinutes: body.delayMinutes },
        ...(changed && { tags: async () => CACHE_TAGS['session.tableDelay'](await loadScheduleTagContext(this.prisma, eventId, matchNos)) }),
      };
    });
  }
}
