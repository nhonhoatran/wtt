import type { Match } from '@kamito/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthTestKit, type TestUser } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { stepUp } from './support/match-flow-helpers.js';
import { publishTeamDraw } from './support/public-team-world.js';
import { cleanupTeamWorlds, teamSubEvent, type TeamWorld } from './support/team-fixtures.js';
import { TieApi, teamDrawWorld, type TeamSide } from './support/team-tie-api.js';

const TEAM_RULE_NAME = 'Đồng đội (ITTF)';
const RUBBER_CRITERIA = ['HEAD_TO_HEAD_POINTS', 'HEAD_TO_HEAD_RUBBER_RATIO', 'HEAD_TO_HEAD_GAME_RATIO', 'HEAD_TO_HEAD_POINT_RATIO', 'DRAW_OF_LOTS'];

/** W8 37a: team scoring policy and tie lifecycle evidence (scoring-mode selection, reopen, re-confirm, withdrawal walkovers). */
describe('team scoring policy and tie lifecycle (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: TestUser;
  let cookie: string;
  let api: TieApi;
  const worlds: TeamWorld[] = [];
  let w: TeamWorld;
  let teams: TeamSide[];
  let drawId: string;
  let ties: Match[];
  const ruleIds: string[] = [];
  const extraDisciplineIds: string[] = [];

  const tieOf = (a: number, b: number) => ties.find((m) => [m.side1EntryId, m.side2EntryId].sort().join() === [teams[a]!.entryId, teams[b]!.entryId].sort().join())!;
  const sideOf = (tie: Match, team: number) => (tie.side1EntryId === teams[team]!.entryId ? 1 : 2) as 1 | 2;
  const post = async (id: string, action: string, body: object = {}) => kit.write('post', `${API}/matches/${id}/${action}`, cookie, { expectedVersion: await api.version(id), ...body });
  const standings = async () => {
    const groups = (await kit.get(`${API}/draws/${drawId}/groups`, cookie).expect(200)).body.data.groups;
    return Object.fromEntries(groups[0].standings.map((s: { entryId: string }) => [s.entryId, s]));
  };

  /** A fresh 3-team group world per lifecycle test, so the tests do not depend on each other's rows. */
  async function freshGroup() {
    ({ w, teams } = await teamDrawWorld(kit, worlds, 'FIVE_SINGLES', 3, 3, { format: 'GROUP_KNOCKOUT' }));
    const rule = await kit.prisma.groupScoringRule.create({
      data: { name: `Policy ${w.tag}`, pointsWin: 2, pointsLoss: 1, pointsWalkoverLoss: 0, pointsUnfinishedLoss: 0, unfinishedMatchScoring: 'AWARD_REMAINING_TO_WINNER', awardedGamePoints: 11, withdrawalPolicy: 'KEEP_PLAYED_RESULTS', tiebreakers: RUBBER_CRITERIA },
    });
    ruleIds.push(rule.id);
    await kit.prisma.subEvent.update({ where: { id: w.subEventId }, data: { groupScoringRuleId: rule.id } });
    drawId = await publishTeamDraw(kit, cookie, w.subEventId, 'GROUP');
    ties = await kit.prisma.match.findMany({ where: { drawId }, orderBy: { matchNo: 'asc' } });
  }

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.createUser({ role: 'ADMIN' });
    cookie = await kit.signIn(admin);
    api = new TieApi(kit, cookie);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    await cleanupTeamWorlds(kit, worlds);
    await kit.prisma.discipline.deleteMany({ where: { id: { in: extraDisciplineIds } } });
    await kit.prisma.groupScoringRule.deleteMany({ where: { id: { in: ruleIds } } });
    await kit.close();
  }, 120_000);

  it('the seeded team rule awards the remaining rubbers and games to the winner and ranks by rubbers; it is not the default rule', async () => {
    const rule = await kit.prisma.groupScoringRule.findFirstOrThrow({ where: { name: TEAM_RULE_NAME } });
    expect(rule).toMatchObject({ unfinishedMatchScoring: 'AWARD_REMAINING_TO_WINNER', isDefault: false });
    expect(rule.tiebreakers).toEqual(RUBBER_CRITERIA);
  });

  it('known gap: a team group sub-event created through the API with no rule gets the default (individual) rule', async () => {
    const world = await teamSubEvent(kit, 'FIVE_SINGLES');
    worlds.push(world);
    const discipline = await kit.prisma.discipline.create({ data: { code: `TG-${world.tag}`, name: `Đồng đội ${world.tag}`, competitorKind: 'TEAM', genderRule: 'OPEN' } });
    extraDisciplineIds.push(discipline.id);
    const created = await kit.write('post', `${API}/events/${world.eventId}/sub-events`, cookie, { disciplineId: discipline.id, format: 'GROUP_KNOCKOUT', teamFormat: 'FIVE_SINGLES' });
    expect(created.status).toBe(201);
    const rule = await kit.prisma.groupScoringRule.findUniqueOrThrow({ where: { id: created.body.data.groupScoringRuleId } });
    const team = await kit.prisma.groupScoringRule.findFirstOrThrow({ where: { name: TEAM_RULE_NAME } });
    expect(rule.isDefault).toBe(true);
    expect(rule.id).not.toBe(team.id);
    expect(rule.tiebreakers).not.toContain('HEAD_TO_HEAD_RUBBER_RATIO');
    // Same scoring mode, but an unfinished loss is worth 1 here and 0 under the team rule.
    expect(rule.unfinishedMatchScoring).toBe('AWARD_REMAINING_TO_WINNER');
    expect([rule.pointsUnfinishedLoss, team.pointsUnfinishedLoss]).toEqual([1, 0]);
  });

  describe('lifecycle (a fresh group per test)', () => {
  beforeEach(freshGroup, 240_000);

  it('a reopened tie has a null stored score, its official rubbers stay, it leaves the table, and re-confirming an unchanged rubber needs no reason', async () => {
    const tie = tieOf(0, 1);
    const win = sideOf(tie, 0);
    const lose = (3 - win) as 1 | 2;
    await api.lineups(tie, teams);
    await api.play(tie.id, [win, win, lose, lose, win]);
    expect(await api.detail(tie.id)).toMatchObject({ status: 'OFFICIAL', games1: expect.any(Number) });
    expect((await standings())[teams[0]!.entryId]).toMatchObject({ played: 1, rubbersFor: 3, rubbersAgainst: 2 });

    await stepUp(kit, cookie, admin.password);
    const reopened = (await post(tie.id, 'reopen', { reason: 'Kiểm tra mở lại' })).body.data;
    expect(reopened).toMatchObject({ status: 'LIVE', games1: null, games2: null });
    expect(reopened.tie).toMatchObject({ score1: win === 1 ? 3 : 2, score2: win === 1 ? 2 : 3 });
    expect(await kit.prisma.teamRubber.count({ where: { matchId: tie.id, status: 'OFFICIAL' } })).toBe(5);
    expect((await standings())[teams[0]!.entryId]).toMatchObject({ played: 0, rubbersFor: 0, rubbersAgainst: 0 });

    // No reason field is part of the re-confirm contract (known gap): the unchanged rubber is accepted and decides the tie again.
    const again = await api.winRubber(tie.id, 5, win);
    expect([again.status, again.body.data.status]).toEqual([200, 'OFFICIAL']);
  });

  it('after a reopen and a flip, official rubbers past the new decision point stay recorded and counted (v1)', async () => {
    const tie = tieOf(0, 1);
    const win = sideOf(tie, 0);
    const lose = (3 - win) as 1 | 2;
    await api.lineups(tie, teams);
    await api.play(tie.id, [win, win, lose, lose, win]);
    await stepUp(kit, cookie, admin.password);
    expect((await post(tie.id, 'reopen', { reason: 'Sửa trận con 3' })).status).toBe(200);
    // Rubber 3 goes to team 0: it now has rubbers 1, 2, 3 and 5 (4-1), the majority being reached at rubber 3.
    expect((await api.winRubber(tie.id, 3, win)).status).toBe(200);
    const detail = await api.detail(tie.id);
    expect(detail).toMatchObject({ status: 'OFFICIAL', winnerSide: win });
    expect(detail.tie.rubbers.map((r: { state: string }) => r.state)).toEqual(Array(5).fill('OFFICIAL'));
    expect(detail.tie).toMatchObject({ score1: win === 1 ? 4 : 1, score2: win === 1 ? 1 : 4 });
    expect((await standings())[teams[0]!.entryId]).toMatchObject({ rubbersFor: 4, rubbersAgainst: 1 });
  });

  it('a withdrawal walkover stores no totals, while standings derive the awarded majority rubbers (3-0) from the rule', async () => {
    const leaver = teams[2]!.entryId;
    const draw = await kit.prisma.draw.findUniqueOrThrow({ where: { id: drawId } });
    const res = await kit.write('post', `${API}/draws/${drawId}/withdraw-entry`, cookie, { entryId: leaver, reason: 'withdrawn', expectedVersion: draw.version });
    expect(res.status).toBe(200);
    const walkovers = await kit.prisma.match.findMany({ where: { drawId, resultType: 'WALKOVER' } });
    expect(walkovers).toHaveLength(2);
    for (const m of walkovers) {
      expect(m).toMatchObject({ status: 'OFFICIAL', games1: null, games2: null });
      expect(await kit.prisma.teamRubber.count({ where: { matchId: m.id } })).toBe(0);
    }
    const rows = await standings();
    // Each of team 0 and 1 won one walkover (derived 3-0 rubbers); their own tie is still unplayed.
    expect(rows[teams[0]!.entryId]).toMatchObject({ rubbersFor: 3, rubbersAgainst: 0 });
    expect(rows[teams[1]!.entryId]).toMatchObject({ rubbersFor: 3, rubbersAgainst: 0 });
    expect(rows[leaver]).toMatchObject({ rubbersFor: 0, rubbersAgainst: 6 });
  });
  });
});
