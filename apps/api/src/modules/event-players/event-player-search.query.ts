import { Injectable, NotFoundException } from '@nestjs/common';
import { normalizePersonName } from '@kamito/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '@kamito/db';

const SEARCH_LIMIT = 20;

/** Players with an entry (any status, alone, in a pair or as a team member) in the event. */
function playerInEventWhere(eventId: string): Prisma.PlayerWhereInput[] {
  const inEvent = { entries: { some: { subEvent: { eventId } } } };
  return [
    { competitor: inEvent },
    { pairsAsA: { some: { competitor: inEvent } } },
    { pairsAsB: { some: { competitor: inEvent } } },
    { teamMemberships: { some: { team: { competitor: inEvent } } } },
  ];
}

@Injectable()
export class EventPlayerSearchQuery {
  constructor(private readonly prisma: PrismaService) {}

  /** Players of the event (confirmed or withdrawn entries) matching the name, with their check-in time. */
  async search(eventId: string, q: string) {
    const event = await this.prisma.event.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!event) throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Không tìm thấy giải đấu' });
    const players = await this.prisma.player.findMany({
      where: { normalizedName: { contains: normalizePersonName(q) }, OR: playerInEventWhere(eventId) },
      select: { id: true, code: true, fullName: true, gender: true, birthYear: true, club: true },
      orderBy: [{ normalizedName: 'asc' }, { id: 'asc' }],
      take: SEARCH_LIMIT,
    });
    const checkIns = await this.prisma.eventCheckIn.findMany({
      where: { eventId, playerId: { in: players.map((p) => p.id) } },
      select: { playerId: true, checkedInAt: true },
    });
    const at = new Map(checkIns.map((row) => [row.playerId, row.checkedInAt.toISOString()]));
    return { data: players.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.fullName,
        gender: p.gender,
        birthYear: p.birthYear,
        club: p.club,
        checkedInAt: at.get(p.id) ?? null,
      })),
    };
  }
}
