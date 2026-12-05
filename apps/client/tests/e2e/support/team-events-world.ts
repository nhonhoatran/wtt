import { randomUUID } from 'node:crypto';
import { REVALIDATE_SECRET_HEADER, publicCacheTags as tags } from '@kamito/shared';
import type { ContentWorld } from './content-fixture';
import { expect } from './fixtures';

export const KO_CODE = 'MT';
export const GROUP_CODE = 'MTG';

export interface TeamRow { entryId: string; slug: string; name: string; nameEn: string; members: string[]; memberIds: string[] }
export interface TeamEventsWorld {
  slug: string;
  /** Knockout of 4: SF1 (#1) OFFICIAL 3-0 (rubbers 4-5 not played), SF2 (#2) LIVE (rubber 1 won by side 2, rubber 2 LIVE), final (#3) SCHEDULED. */
  teams: TeamRow[];
  /** Side 1 of the OFFICIAL tie: won it, so it also plays the final. */
  winner: TeamRow;
  /** A team whose only entry is WITHDRAWN: its team page answers 404. */
  withdrawn: TeamRow;
  officialNo: number;
  liveNo: number;
  liveMatchId: string;
  finalNo: number;
  cleanup: () => Promise<void>;
}

const game = (side: 1 | 2) => (side === 1 ? { score1: 11, score2: 5 } : { score1: 5, score2: 11 });
const rubberWon = (side: 1 | 2) => ({
  status: 'OFFICIAL' as const, resultType: 'NORMAL' as const, winnerSide: side,
  games1: side === 1 ? 3 : 0, games2: side === 1 ? 0 : 3, games: [game(side), game(side), game(side)], officialAt: new Date(),
});

/**
 * A published, ONGOING team event, every row written directly (no admin sign-in, so no login rate limit): a KNOCKOUT
 * team sub-event (4 teams, semifinals and final) and a GROUP_KNOCKOUT one (3 teams in group A, rubbers in the standings).
 * Only its own rows are removed.
 */
export async function createTeamEventsWorld(cms: ContentWorld): Promise<TeamEventsWorld> {
  const db = cms.db;
  const tag = randomUUID().slice(0, 8);
  const slug = `${cms.tag}-teams`;
  const created = { eventId: '', disciplineId: '', venueId: '', playerIds: [] as string[], teamIds: [] as string[], competitorIds: [] as string[] };
  const refresh = async () => {
    const response = await fetch(`${process.env.E2E_SITE_URL}/api/revalidate`, {
      method: 'POST',
      headers: { [REVALIDATE_SECRET_HEADER]: process.env.REVALIDATE_SECRET!, 'content-type': 'application/json' },
      body: JSON.stringify({ tags: [tags.event(slug), tags.schedule(slug), tags.players(), tags.resultsStrip(), tags.draw(slug, KO_CODE), tags.groups(slug, GROUP_CODE), ...[1, 2, 3].map((n) => tags.match(slug, n))] }),
    });
    expect(response.status).toBe(200);
  };
  const cleanup = async () => {
    await db.draw.deleteMany({ where: { subEvent: { eventId: created.eventId } } });
    await db.entry.deleteMany({ where: { subEvent: { eventId: created.eventId } } });
    await db.competitor.deleteMany({ where: { id: { in: created.competitorIds } } });
    await db.team.deleteMany({ where: { id: { in: created.teamIds } } });
    await db.player.deleteMany({ where: { id: { in: created.playerIds } } });
    await db.event.deleteMany({ where: { id: created.eventId } });
    if (created.venueId) await db.venue.deleteMany({ where: { id: created.venueId } });
    if (created.disciplineId) await db.discipline.deleteMany({ where: { id: created.disciplineId } });
  };
  const addTeam = async (subEventId: string, n: number): Promise<TeamRow> => {
    const players = [1, 2, 3].map((i) => {
      const fullName = `Thành viên ${n}.${i} ${tag}`;
      return { id: randomUUID(), code: `TE${tag}${n}${i}`, slug: `te-${tag}-${n}-${i}`, fullName, normalizedName: fullName.toLowerCase(), gender: 'MALE' as const, countryCode: 'VN', isPublicProfile: true };
    });
    await db.player.createMany({ data: players });
    created.playerIds.push(...players.map((p) => p.id));
    const name = `Đội ${n} ${tag}`;
    const nameEn = `Team ${n} ${tag}`;
    const team = await db.team.create({ data: {
      slug: `team-${tag}-${n}`, name, nameEn, club: `CLB ${n} ${tag}`, captainPlayerId: players[0]!.id,
      members: { create: players.map((p) => ({ playerId: p.id })) },
    } });
    created.teamIds.push(team.id);
    const competitor = await db.competitor.create({ data: { type: 'TEAM', teamId: team.id, displayName: name } });
    created.competitorIds.push(competitor.id);
    const entry = await db.entry.create({ data: { subEventId, competitorId: competitor.id, stage: 'MAIN' } });
    return { entryId: entry.id, slug: team.slug, name, nameEn, members: players.map((p) => p.fullName), memberIds: players.map((p) => p.id) };
  };
  const lineups = async (matchId: string, one: TeamRow, two: TeamRow) => {
    await db.teamTieLineup.createMany({ data: [
      ...['A', 'B', 'C'].map((slot, i) => ({ matchId, side: 1, slot, playerId: one.memberIds[i]! })),
      ...['X', 'Y', 'Z'].map((slot, i) => ({ matchId, side: 2, slot, playerId: two.memberIds[i]! })),
    ] });
  };
  try {
    const today = new Date().toISOString().slice(0, 10);
    const day = (offset: number) => new Date(Date.parse(today) + offset * 86_400_000);
    const eventType = await db.eventType.findFirstOrThrow({ where: { isActive: true } });
    const event = await db.event.create({ data: {
      slug, name: `Giải đồng đội ${tag}`, nameEn: `Team event ${tag}`, eventTypeId: eventType.id, timezone: 'UTC',
      startDate: day(-1), endDate: day(1), publishStatus: 'PUBLISHED', publishedAt: new Date(),
    } });
    created.eventId = event.id;
    const discipline = await db.discipline.create({ data: { code: `TM-${tag}`, name: `Đồng đội ${tag}`, competitorKind: 'TEAM', genderRule: 'MEN' } });
    created.disciplineId = discipline.id;
    const matchFormat = await db.matchFormat.findFirstOrThrow();
    const sub = (code: string, name: string, nameEn: string, format: 'KNOCKOUT' | 'GROUP_KNOCKOUT') => db.subEvent.create({ data: {
      eventId: event.id, disciplineId: discipline.id, code, name, nameEn, format, matchFormatId: matchFormat.id, teamFormat: 'FIVE_SINGLES',
    } });
    const published = { status: 'PUBLISHED' as const, publishedAt: new Date(), randomSeed: tag };

    const ko = await sub(KO_CODE, 'Đồng đội nam', "Men's Teams", 'KNOCKOUT');
    const teams: TeamRow[] = [];
    for (let n = 1; n <= 4; n++) teams.push(await addTeam(ko.id, n));
    const [t1, t2, t3, t4] = teams as [TeamRow, TeamRow, TeamRow, TeamRow];
    const main = await db.draw.create({ data: { subEventId: ko.id, kind: 'MAIN', size: 4, ...published } });
    const round = (number: number, code: string) => db.round.create({ data: { drawId: main.id, scopeKey: 'S1', number, code } });
    const [semis, finalRound] = [await round(1, 'SF'), await round(2, 'F')];
    const base = { eventId: event.id, subEventId: ko.id, drawId: main.id };
    const final = await db.match.create({ data: {
      ...base, roundId: finalRound.id, orderInRound: 1, matchNo: 3, side1EntryId: t1.entryId, side2Source: { type: 'WINNER_OF', matchNo: 2 },
    } });
    const semi = (matchNo: number, one: TeamRow, two: TeamRow) => db.match.create({ data: {
      ...base, roundId: semis.id, orderInRound: matchNo, matchNo, side1EntryId: one.entryId, side2EntryId: two.entryId, nextMatchId: final.id, nextMatchSide: matchNo,
    } });
    const [sf1, sf2] = [await semi(1, t1, t2), await semi(2, t3, t4)];

    await lineups(sf1.id, t1, t2);
    for (const number of [1, 2, 3]) await db.teamRubber.create({ data: { matchId: sf1.id, number, ...rubberWon(1) } });
    for (const number of [4, 5]) await db.teamRubber.create({ data: { matchId: sf1.id, number } });
    await db.match.update({ where: { id: sf1.id }, data: { status: 'OFFICIAL', resultType: 'NORMAL', winnerSide: 1, games1: 3, games2: 0, startedAt: new Date(), officialAt: new Date() } });
    await db.teamTieLineup.createMany({ data: ['A', 'B', 'C'].map((slot, i) => ({ matchId: final.id, side: 1, slot, playerId: t1.memberIds[i]! })) }); // saved before play: never public

    await lineups(sf2.id, t3, t4);
    await db.teamRubber.create({ data: { matchId: sf2.id, number: 1, ...rubberWon(2) } });
    await db.teamRubber.create({ data: { matchId: sf2.id, number: 2, status: 'LIVE', games: [game(2)], startedAt: new Date() } });
    await db.match.update({ where: { id: sf2.id }, data: { status: 'LIVE', startedAt: new Date() } });

    const grouped = await sub(GROUP_CODE, 'Đồng đội nam (bảng)', "Men's Teams (groups)", 'GROUP_KNOCKOUT');
    const groupTeams = [await addTeam(grouped.id, 5), await addTeam(grouped.id, 6), await addTeam(grouped.id, 7)];
    const groupDraw = await db.draw.create({ data: { subEventId: grouped.id, kind: 'GROUP', groupCount: 1, advancePerGroup: 2, ...published } });
    const group = await db.group.create({ data: { drawId: groupDraw.id, code: 'A', order: 1 } });
    await db.groupMember.createMany({ data: groupTeams.map((team, i) => ({ groupId: group.id, entryId: team.entryId, slot: i + 1 })) });
    await db.groupStanding.createMany({ data: groupTeams.map((team, i) => ({
      groupId: group.id, entryId: team.entryId, rank: i + 1, ...(i === 0 ? { played: 2, won: 2, matchPoints: 4, rubbersFor: 5, rubbersAgainst: 1 } : {}),
    })) });
    const withdrawn = await addTeam(grouped.id, 8);
    await db.entry.update({ where: { id: withdrawn.entryId }, data: { status: 'WITHDRAWN' } });

    // The final (side 1 = a team) sits on a table of today's session, so the schedule lists it.
    const venue = await db.venue.create({ data: { name: `Địa điểm ${tag}`, tables: { create: [{ code: 'T1', order: 0 }] } }, include: { tables: true } });
    created.venueId = venue.id;
    const session = await db.eventSession.create({ data: {
      eventId: event.id, venueId: venue.id, code: 'S01', name: 'Buổi sáng', nameEn: 'Morning', date: new Date(today), startTime: new Date(`${today}T00:00:00Z`),
      tables: { create: [{ tableId: venue.tables[0]!.id, order: 0 }] },
    } });
    await db.match.update({ where: { id: final.id }, data: { sessionId: session.id, tableId: venue.tables[0]!.id, orderInSession: 1, scheduledAt: new Date(`${today}T03:00:00Z`) } });
    await refresh();
    return {
      slug, teams, winner: t1, withdrawn, officialNo: sf1.matchNo, liveNo: sf2.matchNo, liveMatchId: sf2.id, finalNo: final.matchNo, cleanup,
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
