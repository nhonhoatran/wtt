import type { PrismaClient } from '@kamito/db';
import type { EloEventInfo, EloMatchInput, IsoDate } from '@kamito/ranking-engine';
import { fromIsoDate, toIsoDate } from './ranking-dates.js';

export interface EloMatchSource {
  matches: EloMatchInput[];
  events: Map<string, EloEventInfo>;
  playerNames: Map<string, string>;
}

/** Official singles matches of the list's sub-events in events that ended by `asOf` (E9). Rating rules are applied by the engine. */
export async function loadEloMatches(prisma: PrismaClient, listId: string, asOf: IsoDate): Promise<EloMatchSource> {
  const rows = await prisma.match.findMany({
    where: {
      status: 'OFFICIAL',
      isVoided: false,
      subEvent: { rankingListId: listId, discipline: { competitorKind: 'SINGLES' } },
      event: { isCancelled: false, endDate: { lte: fromIsoDate(asOf) } },
    },
    select: {
      id: true,
      matchNo: true,
      eventId: true,
      resultType: true,
      winnerSide: true,
      games1: true,
      games2: true,
      side1Entry: { select: { competitor: { select: { playerId: true } } } },
      side2Entry: { select: { competitor: { select: { playerId: true } } } },
      event: { select: { slug: true, name: true, nameEn: true, startDate: true, endDate: true, eventType: { select: { code: true } } } },
    },
  });

  const events = new Map<string, EloEventInfo>();
  const matches: EloMatchInput[] = rows.map((row) => {
    if (!events.has(row.eventId)) {
      events.set(row.eventId, {
        eventId: row.eventId,
        startDate: toIsoDate(row.event.startDate),
        endDate: toIsoDate(row.event.endDate),
        eventSlug: row.event.slug,
        eventName: row.event.name,
        eventNameEn: row.event.nameEn,
        eventTypeCode: row.event.eventType.code,
      });
    }
    return {
      matchId: row.id,
      matchNo: row.matchNo,
      eventId: row.eventId,
      resultType: row.resultType,
      winnerSide: row.winnerSide,
      games1: row.games1,
      games2: row.games2,
      side1PlayerId: row.side1Entry?.competitor.playerId ?? null,
      side2PlayerId: row.side2Entry?.competitor.playerId ?? null,
    };
  });

  const playerIds = new Set<string>();
  for (const m of matches) {
    if (m.side1PlayerId) playerIds.add(m.side1PlayerId);
    if (m.side2PlayerId) playerIds.add(m.side2PlayerId);
  }
  const players = playerIds.size
    ? await prisma.player.findMany({ where: { id: { in: [...playerIds] } }, select: { id: true, fullName: true } })
    : [];
  return { matches, events, playerNames: new Map(players.map((p) => [p.id, p.fullName])) };
}
