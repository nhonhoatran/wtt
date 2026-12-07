import { Injectable } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import type { PublicAccountMatch, PublicAccountMatches } from '@kamito/shared';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PUBLIC_PLAYER_MATCH_SELECT, publicPlayerSideWhere, toPublicPlayerMatch } from '../../public-players/public-player-matches.js';
import { yesterdayUtc } from '../../public-players/public-player-upcoming.query.js';
import { publicScope } from '../../public-scope/public-scope.js';
import { ScheduleForecastService, withForecast } from '../../scheduling/schedule-forecast-loader.js';

const OPEN_LIMIT = 10;
const RECENT_LIMIT = 5;
const RECENT_DAYS = 7;
const DAY_MS = 86_400_000;

const SELECT = { ...PUBLIC_PLAYER_MATCH_SELECT, id: true, sessionId: true } as const;
type Row = Prisma.MatchGetPayload<{ select: typeof SELECT }>;

/** Ids of every player on both sides of a match row (a singles competitor or both members of a pair). */
const playerIdsOf = (row: Row): Set<string> => new Set([row.side1Entry, row.side2Entry].flatMap((side) => {
  const competitor = side?.competitor;
  return competitor ? [competitor.player?.id, competitor.pair?.playerA.id, competitor.pair?.playerB.id].filter((id): id is string => Boolean(id)) : [];
}));

@Injectable()
export class AccountMatchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly forecasts: ScheduleForecastService,
  ) {}

  /** Public-scope matches of the caller's APPROVED players: LIVE, then next scheduled, then results of the last 7 days. Private profiles included: only the claimer sees them. */
  async list(userId: string): Promise<PublicAccountMatches> {
    const claims = await this.prisma.playerClaim.findMany({
      where: { publicUserId: userId, status: 'APPROVED', playerId: { not: null } },
      select: { playerId: true },
    });
    const mine = [...new Set(claims.map((claim) => claim.playerId).filter((id): id is string => id !== null))];
    if (!mine.length) return { items: [] };
    const recentFrom = new Date(Date.now() - RECENT_DAYS * DAY_MS);
    const [open, recent] = await Promise.all([
      this.prisma.match.findMany({
        where: { AND: [
          publicScope.matchIn({}),
          { isVoided: false },
          // A never-played match of a finished event is not upcoming; LIVE always is. A withdrawn entry will not play.
          { OR: [{ status: 'LIVE' }, { status: 'SCHEDULED', event: { endDate: { gte: yesterdayUtc() } } }] },
          publicPlayerSideWhere(mine, 'CONFIRMED'),
        ] },
        select: SELECT,
        // Enum order SCHEDULED < LIVE < OFFICIAL: descending puts LIVE first.
        orderBy: [{ status: 'desc' }, { scheduledAt: { sort: 'asc', nulls: 'last' } }, { eventId: 'asc' }, { matchNo: 'asc' }],
        take: OPEN_LIMIT,
      }),
      this.prisma.match.findMany({
        where: { AND: [publicScope.matchIn({}), { isVoided: false, status: 'OFFICIAL', officialAt: { gte: recentFrom } }, publicPlayerSideWhere(mine)] },
        select: SELECT,
        orderBy: [{ officialAt: 'desc' }, { id: 'asc' }],
        take: RECENT_LIMIT,
      }),
    ]);
    // The two reads are not one snapshot: a match going LIVE -> OFFICIAL in between could show up in both.
    const rows = [...new Map([...open, ...recent].map((row) => [row.id, row])).values()];
    const forecast = await this.forecasts.forSessions(rows.flatMap((row) => (row.sessionId && row.status === 'SCHEDULED' ? [row.sessionId] : [])));
    const items: PublicAccountMatch[] = rows.map((row) => {
      const onMatch = playerIdsOf(row);
      return { ...withForecast(toPublicPlayerMatch(row), forecast.get(row.id)), forPlayerIds: mine.filter((id) => onMatch.has(id)) };
    });
    return { items };
  }
}
