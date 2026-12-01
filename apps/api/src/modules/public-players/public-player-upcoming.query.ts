import { Injectable } from '@nestjs/common';
import { publicPlayerIdFromSlug, type PublicPlayerUpcoming } from '@kamito/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { publicScope } from '../public-scope/public-scope.js';
import { PUBLIC_PROFILE_WHERE } from './public-players.query.js';
import { PUBLIC_PLAYER_MATCH_SELECT, publicPlayerSideWhere, toPublicPlayerMatch } from './public-player-matches.js';

const UPCOMING_LIMIT = 3;
/** Midnight UTC of yesterday: a match whose event ended before this day is not upcoming. */
export const yesterdayUtc = () => new Date(Date.parse(new Date().toISOString().slice(0, 10)) - 86_400_000);

@Injectable()
export class PublicPlayerUpcomingQuery {
  constructor(private readonly prisma: PrismaService) {}

  /** LIVE first, then the next scheduled matches; null (like the profile) when the player has no public page. */
  async upcoming(slug: string): Promise<PublicPlayerUpcoming | null> {
    const id = publicPlayerIdFromSlug(slug);
    const player = await this.prisma.player.findFirst({ where: { ...PUBLIC_PROFILE_WHERE, ...(id ? { id } : { slug }) }, select: { id: true } });
    if (!player) return null;
    const rows = await this.prisma.match.findMany({
      where: { AND: [
        publicScope.matchIn({}),
        { isVoided: false },
        // A never-played match of a finished event is not "next"; LIVE always is. Day boundary: UTC date, event ended yesterday or later.
        { OR: [{ status: 'LIVE' }, { status: 'SCHEDULED', event: { endDate: { gte: yesterdayUtc() } } }] },
        // A withdrawn entry (or pair) will not play.
        publicPlayerSideWhere([player.id], 'CONFIRMED'),
      ] },
      select: PUBLIC_PLAYER_MATCH_SELECT,
      // Enum order SCHEDULED < LIVE < OFFICIAL: descending puts LIVE first.
      orderBy: [{ status: 'desc' }, { scheduledAt: { sort: 'asc', nulls: 'last' } }, { eventId: 'asc' }, { matchNo: 'asc' }],
      take: UPCOMING_LIMIT,
    });
    return { items: rows.map(toPublicPlayerMatch) };
  }
}
