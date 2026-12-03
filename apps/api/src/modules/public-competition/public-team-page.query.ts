import { Injectable } from '@nestjs/common';
import type { PublicTeamPage } from '@kamito/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { parsePublicCode } from '../public-scope/public-query-params.js';
import { publicScope } from '../public-scope/public-scope.js';
import { PLAYER_SELECT } from './public-bracket.query.js';
import { subEventNames, toPlayerName } from './public-bracket.serializer.js';
import { PUBLIC_MATCH_CARD_SELECT, toPublicMatchCard } from './public-match.serializer.js';

const NAMED = { select: { name: true, nameEn: true } } as const;

@Injectable()
export class PublicTeamPageQuery {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Null unless the team has a confirmed entry in a sub-event of this public event. Two queries: the team with
   * its members and entry, then its ties in schedule order. Members carry public names only (no birth year or contact).
   */
  async team(slug: string, teamSlugParam: string): Promise<PublicTeamPage | null> {
    const teamSlug = parsePublicCode(teamSlugParam);
    if (!teamSlug) return null;
    const entryWhere = { ...publicScope.entry, subEvent: { event: publicScope.event(slug) } };
    const team = await this.prisma.team.findFirst({
      where: { slug: teamSlug, competitor: { entries: { some: entryWhere } } },
      select: {
        slug: true,
        name: true,
        nameEn: true,
        club: true,
        captainPlayerId: true,
        members: { orderBy: [{ createdAt: 'asc' }, { playerId: 'asc' }], select: { playerId: true, player: PLAYER_SELECT } },
        competitor: {
          select: {
            entries: {
              where: entryWhere,
              take: 1,
              select: { id: true, subEvent: { select: { code: true, name: true, nameEn: true, discipline: NAMED, category: NAMED } } },
            },
          },
        },
      },
    });
    const entry = team?.competitor?.entries[0];
    if (!team || !entry) return null;

    const ties = await this.prisma.match.findMany({
      where: { ...publicScope.match(slug), OR: [{ side1EntryId: entry.id }, { side2EntryId: entry.id }] },
      select: PUBLIC_MATCH_CARD_SELECT,
      orderBy: [{ scheduledAt: { sort: 'asc', nulls: 'last' } }, { matchNo: 'asc' }],
    });
    return {
      team: { slug: team.slug, name: team.name, nameEn: team.nameEn, club: team.club },
      subEvent: { code: entry.subEvent.code, ...subEventNames(entry.subEvent) },
      members: team.members.map((m) => ({ ...toPlayerName(m.player), isCaptain: m.playerId === team.captainPlayerId })),
      ties: ties.map(toPublicMatchCard),
    };
  }
}
