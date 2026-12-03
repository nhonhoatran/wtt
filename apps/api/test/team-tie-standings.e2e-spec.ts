import type { Match } from '@kamito/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadAutoSchedule } from '../src/modules/scheduling/auto-schedule-data.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { publishTeamDraw } from './support/public-team-world.js';
import { cleanupTeamWorlds, createTeamPlayers, type TeamWorld } from './support/team-fixtures.js';
import { scheduleOnTable, TieApi, teamDrawWorld, type TeamSide } from './support/team-tie-api.js';

const ITTF = ['HEAD_TO_HEAD_POINTS', 'HEAD_TO_HEAD_RUBBER_RATIO', 'HEAD_TO_HEAD_GAME_RATIO', 'HEAD_TO_HEAD_POINT_RATIO'];

describe('team ties in groups, schedule and sheets (real Postgres)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let api: TieApi;
  const worlds: TeamWorld[] = [];
  let w: TeamWorld;
  let teams: TeamSide[];
  let drawId: string;
  let ties: Match[];
  let singles: Match;
  let ruleId: string;
  let disciplineId: string;
  let venueId: string | undefined;

  const tieOf = (a: number, b: number) => ties.find((m) => [m.side1EntryId, m.side2EntryId].sort().join() === [teams[a]!.entryId, teams[b]!.entryId].sort().join())!;
  /** Plays the tie of teams `winner` and `loser` so that `winner` wins with the given rubber sequence (true = winner takes it). */
  const playTie = async (winner: number, loser: number, sequence: boolean[]) => {
    const tie = tieOf(winner, loser);
    const side = tie.side1EntryId === teams[winner]!.entryId ? 1 : 2;
    await api.lineups(tie, teams);
    await api.play(tie.id, sequence.map((won) => (won ? side : ((3 - side) as 1 | 2))));
  };

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    api = new TieApi(kit, cookie);
    ({ w, teams } = await teamDrawWorld(kit, worlds, 'FIVE_SINGLES', 3, 3, { format: 'GROUP_KNOCKOUT' }));
    const rule = await kit.prisma.groupScoringRule.create({
      data: { name: `Teams ${w.tag}`, pointsWin: 2, pointsLoss: 1, pointsWalkoverLoss: 0, pointsUnfinishedLoss: 0, unfinishedMatchScoring: 'AWARD_REMAINING_TO_WINNER', awardedGamePoints: 11, tiebreakers: ITTF },
    });
    ruleId = rule.id;
    await kit.prisma.subEvent.update({ where: { id: w.subEventId }, data: { groupScoringRuleId: ruleId } });
    drawId = await publishTeamDraw(kit, cookie, w.subEventId, 'GROUP');
    ties = await kit.prisma.match.findMany({ where: { drawId }, orderBy: { matchNo: 'asc' } });

    // A singles sub-event of the same event: a member of team 0 against a player of no team.
    const discipline = await kit.prisma.discipline.create({ data: { code: `MS-${w.tag}`, name: `Đơn ${w.tag}`, competitorKind: 'SINGLES', genderRule: 'MEN' } });
    disciplineId = discipline.id;
    const { matchFormatId } = await kit.prisma.subEvent.findUniqueOrThrow({ where: { id: w.subEventId } });
    const sub = await kit.prisma.subEvent.create({ data: { eventId: w.eventId, disciplineId, code: discipline.code, format: 'KNOCKOUT', matchFormatId } });
    const [loner] = await createTeamPlayers(kit, w, 1);
    for (const playerId of [teams[0]!.playerIds[0]!, loner!]) {
      const competitor = await kit.prisma.competitor.create({ data: { type: 'PLAYER', playerId, displayName: `Singles ${playerId.slice(0, 4)}` } });
      await kit.prisma.entry.create({ data: { subEventId: sub.id, competitorId: competitor.id } });
    }
    singles = await kit.prisma.match.findFirstOrThrow({ where: { drawId: await publishTeamDraw(kit, cookie, sub.id, 'MAIN') } });
  }, 240_000);

  afterAll(async () => {
    if (!kit) return;
    await cleanupTeamWorlds(kit, worlds);
    await kit.prisma.discipline.deleteMany({ where: { id: disciplineId } });
    await kit.prisma.groupScoringRule.deleteMany({ where: { id: ruleId } });
    if (venueId) await kit.prisma.venue.deleteMany({ where: { id: venueId } });
    await kit.close();
  }, 120_000);

  it('a line-up on a singles match is refused', async () => {
    const res = await api.lineup(singles.id, 1, { A: teams[0]!.playerIds[0]! });
    expect([res.status, res.body.error.code]).toEqual([422, 'NOT_A_TEAM_ENTRY']);
  });

  it('warns when a team member is LIVE in a singles match, both ways', async () => {
    const tie = tieOf(0, 1);
    await api.lineups(tie, teams);
    await kit.prisma.match.update({ where: { id: singles.id }, data: { status: 'LIVE', startedAt: new Date() } });
    const started = await api.rubber(tie.id, 1, { confirm: false });
    expect([started.status, started.body.warnings]).toEqual([200, ['PLAYER_BUSY']]);
    await kit.prisma.match.update({ where: { id: singles.id }, data: { status: 'SCHEDULED', startedAt: null } });

    const version = (await kit.prisma.match.findUniqueOrThrow({ where: { id: singles.id } })).version;
    const start = await kit.write('post', `${API}/matches/${singles.id}/start`, cookie, { expectedVersion: version });
    expect([start.status, start.body.warnings]).toEqual([200, ['PLAYER_BUSY']]);
    await kit.write('post', `${API}/matches/${singles.id}/un-start`, cookie, { expectedVersion: version + 1 }).expect(200);
  });

  it('a 3-way tie on points is separated by rubbers between the teams, and the rows carry rubbers', async () => {
    await playTie(0, 1, [true, false, true, false, true]);
    await playTie(1, 2, [true, true, true]);
    await playTie(2, 0, [true, false, true, true]);
    const groups = (await kit.get(`${API}/draws/${drawId}/groups`, cookie).expect(200)).body.data.groups;
    const rows = groups[0].standings.map((s: { entryId: string; rank: number; matchPoints: number; rubbersFor: number; rubbersAgainst: number }) => [s.entryId, s.rank, s.matchPoints, s.rubbersFor, s.rubbersAgainst]);
    expect(rows).toEqual([
      [teams[1]!.entryId, 1, 3, 5, 3],
      [teams[0]!.entryId, 2, 3, 4, 5],
      [teams[2]!.entryId, 3, 3, 3, 4],
    ]);
  });

  it('match sheets list the rubbers of a tie and none for a singles match; a tie lasts rubber count x estimate', async () => {
    const tie = tieOf(0, 1);
    const table = await scheduleOnTable(kit, w, [tie.id, singles.id]);
    venueId = table.venueId;
    const sheets = (await kit.get(`${API}/events/${w.eventId}/match-sheets?sessionId=${table.sessionId}`, cookie).expect(200)).body.data.sheets;
    const sheetOf = (id: string) => sheets.find((s: { matchId: string }) => s.matchId === id);
    expect(sheetOf(tie.id).rubbers).toEqual(['A – X', 'B – Y', 'C – Z', 'A – Y', 'B – X'].map((label, i) => ({ number: i + 1, label })));
    expect(sheetOf(singles.id).rubbers).toBeNull();

    const sub = await kit.prisma.subEvent.findUniqueOrThrow({ where: { id: w.subEventId }, include: { matchFormat: true } });
    const plan = await loadAutoSchedule(kit.prisma, w.eventId, [table.sessionId]);
    const duration = (id: string) => plan.matches.find((m) => m.id === id)!.durationMinutes;
    expect([duration(tie.id), duration(singles.id)]).toEqual([5 * sub.matchFormat.estimatedMinutes, sub.matchFormat.estimatedMinutes]);
  });
});
