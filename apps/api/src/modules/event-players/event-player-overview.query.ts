import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { isReadyForResult } from '../matches/match-result-view.js';
import type { Prisma } from '@kamito/db';

const PLAYER_BRIEF = { id: true, fullName: true, club: true } as const;
// Same rows the results list shows: published draws only, no BYE, no voided group match.
const LISTED_MATCH: Prisma.MatchWhereInput = {
  isVoided: false,
  draw: { status: 'PUBLISHED' },
  OR: [{ resultType: null }, { resultType: { not: 'BYE' } }],
};
const DRAW_BRIEF = { select: { id: true, kind: true, status: true, version: true, subEventId: true } } as const;

/** Entries of one event whose competitor is the player, a pair containing the player or a team with the player as member. */
export function entriesOfPlayerWhere(eventId: string, playerId: string): Prisma.EntryWhereInput {
  return {
    subEvent: { eventId },
    competitor: {
      OR: [{ playerId }, { pair: { OR: [{ playerAId: playerId }, { playerBId: playerId }] } }, { team: { members: { some: { playerId } } } }],
    },
  };
}

type DrawBrief = { id: string; kind: string; status: string; version: number; subEventId: string };
const drawInfo = (draw: DrawBrief) => ({
  drawId: draw.id,
  drawKind: draw.kind,
  drawStatus: draw.status,
  drawVersion: draw.version,
  subEventId: draw.subEventId,
});

@Injectable()
export class EventPlayerOverviewQuery {
  constructor(private readonly prisma: PrismaService) {}

  /** Everything the desk needs about one player in one event; 404 when the player has no entry there. */
  async get(eventId: string, playerId: string) {
    const player = await this.prisma.player.findUnique({ where: { id: playerId }, select: { ...PLAYER_BRIEF, code: true, gender: true, birthYear: true } });
    const entries = player
      ? await this.prisma.entry.findMany({
          where: entriesOfPlayerWhere(eventId, playerId),
          include: {
            subEvent: { select: { id: true, code: true, name: true } },
            competitor: {
              select: {
                type: true,
                displayName: true,
                player: { select: PLAYER_BRIEF },
                pair: { select: { playerA: { select: PLAYER_BRIEF }, playerB: { select: PLAYER_BRIEF } } },
                team: { select: { members: { select: { player: { select: PLAYER_BRIEF } }, orderBy: [{ createdAt: 'asc' }, { playerId: 'asc' }] } } },
              },
            },
          },
          orderBy: [{ subEvent: { code: 'asc' } }, { stage: 'asc' }, { id: 'asc' }],
        })
      : [];
    if (!player || entries.length === 0) {
      throw new NotFoundException({ code: 'PLAYER_NOT_IN_EVENT', message: 'VĐV không có đăng ký trong giải này' });
    }
    const entryIds = entries.map((e) => e.id);
    const [positions, members, matches, checkIn] = await Promise.all([
      this.prisma.bracketPosition.findMany({
        where: { entryId: { in: entryIds } },
        include: { draw: DRAW_BRIEF },
        orderBy: [{ drawId: 'asc' }, { position: 'asc' }],
      }),
      this.prisma.groupMember.findMany({
        where: { entryId: { in: entryIds } },
        include: { group: { include: { draw: DRAW_BRIEF } } },
        orderBy: [{ groupId: 'asc' }],
      }),
      this.prisma.match.findMany({
        where: {
          AND: [
            { eventId, status: { in: ['SCHEDULED', 'LIVE'] } },
            LISTED_MATCH,
            { OR: [{ side1EntryId: { in: entryIds } }, { side2EntryId: { in: entryIds } }] },
          ],
        },
        include: { table: { select: { code: true, displayName: true } }, subEvent: { select: { code: true } } },
        orderBy: [{ scheduledAt: 'asc' }, { matchNo: 'asc' }],
      }),
      this.prisma.eventCheckIn.findUnique({ where: { eventId_playerId: { eventId, playerId } } }),
    ]);
    const checker = checkIn ? await this.prisma.user.findUnique({ where: { id: checkIn.checkedInById }, select: { name: true } }) : null;

    const published = new Set<string>();
    for (const p of positions) if (p.entryId && p.draw.status !== 'DRAFT') published.add(p.entryId);
    for (const m of members) if (m.group.draw.status !== 'DRAFT') published.add(m.entryId);
    return {
      data: {
        player: { id: player.id, code: player.code, name: player.fullName, gender: player.gender, birthYear: player.birthYear, club: player.club },
        checkIn: checkIn ? { at: checkIn.checkedInAt.toISOString(), byName: checker?.name ?? null } : null,
        entries: entries.map((e) => ({
          id: e.id,
          subEventId: e.subEvent.id,
          subEventCode: e.subEvent.code,
          subEventName: e.subEvent.name ?? e.subEvent.code,
          status: e.status,
          stage: e.stage,
          seed: e.seed,
          type: e.competitor.type,
          displayName: e.competitor.displayName,
          players: e.competitor.team
            ? e.competitor.team.members.map((m) => m.player)
            : e.competitor.pair
              ? [e.competitor.pair.playerA, e.competitor.pair.playerB]
              : e.competitor.player
                ? [e.competitor.player]
                : [],
          inPublishedDraw: published.has(e.id),
        })),
        slots: [
          ...positions.flatMap((p) =>
            p.entryId ? [{ kind: 'BRACKET' as const, entryId: p.entryId, positionId: p.id, groupId: null, groupCode: null, ...drawInfo(p.draw) }] : [],
          ),
          ...members.map((m) => ({
            kind: 'GROUP' as const,
            entryId: m.entryId,
            positionId: null,
            groupId: m.groupId,
            groupCode: m.group.code,
            ...drawInfo(m.group.draw),
          })),
        ],
        openMatches: matches.map((m) => ({
          id: m.id,
          eventId: m.eventId,
          matchNo: m.matchNo,
          status: m.status,
          subEventCode: m.subEvent.code,
          tableName: m.table ? (m.table.displayName ?? m.table.code) : null,
          scheduledAt: m.scheduledAt?.toISOString() ?? null,
          ready: isReadyForResult(m),
          version: m.version,
        })),
      },
    };
  }
}
