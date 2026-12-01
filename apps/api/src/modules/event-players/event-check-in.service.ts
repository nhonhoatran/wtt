import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { entriesOfPlayerWhere, EventPlayerOverviewQuery } from './event-player-overview.query.js';

@Injectable()
export class EventCheckInService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly overview: EventPlayerOverviewQuery,
  ) {}

  /**
   * Marks the player present (insert, duplicates skipped so the first time stays) or absent (row deleted).
   * Both are single statements, so a double tap cannot fail; the audit row is written only when a row really changed.
   */
  async set(eventId: string, playerId: string, present: boolean, actorId: string) {
    await this.prisma.$transaction(async (tx) => {
      const entry = await tx.entry.findFirst({ where: entriesOfPlayerWhere(eventId, playerId), select: { id: true } });
      if (!entry) throw new NotFoundException({ code: 'PLAYER_NOT_IN_EVENT', message: 'VĐV không có đăng ký trong giải này' });
      const { count } = present
        ? await tx.eventCheckIn.createMany({ data: [{ eventId, playerId, checkedInById: actorId }], skipDuplicates: true })
        : await tx.eventCheckIn.deleteMany({ where: { eventId, playerId } });
      if (count === 0) return;
      await this.audit.record(
        { action: 'event.checkIn', entity: 'Event', entityId: eventId, before: { present: !present }, after: { present, playerId } },
        tx,
      );
    });
    return this.overview.get(eventId, playerId);
  }
}
