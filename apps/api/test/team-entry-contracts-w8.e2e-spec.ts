import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { lockDisciplineForKindChange } from '../src/modules/disciplines/discipline-kind-lock.js';
import { ROUTE_TAG_RULES } from '../src/modules/revalidation/route-tag-coverage.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { withHeldTransaction, waitUntilBlockedBy } from './support/held-transaction.js';
import { seedSecondDrawTie } from './support/team-cross-draw-fixture.js';
import { cleanupTeamWorlds, createTeamEntry, createTeamPlayers, seedLineup, seedRubber, teamSubEvent, teamTie, type TeamWorld } from './support/team-fixtures.js';

const REASON = 'Đội rút khỏi giải đấu';
const ROUTES = {
  create: 'POST /admin/sub-events/:subEventId/team-entries',
  rename: 'PATCH /admin/entries/:entryId/team',
  addMember: 'POST /admin/entries/:entryId/team-members',
  removeMember: 'DELETE /admin/entries/:entryId/team-members/:playerId',
  captain: 'PUT /admin/entries/:entryId/team-captain',
};

describe('team entry contracts (W8): kind-change race, cross-draw replace, tags and roles (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  const worlds: TeamWorld[] = [];
  const disciplineIds: string[] = [];
  const rankingListIds: string[] = [];

  const world = async () => {
    const w = await teamSubEvent(kit, 'FIVE_SINGLES');
    worlds.push(w);
    return w;
  };
  const freeDiscipline = async (competitorKind: 'SINGLES' | 'TEAM') => {
    const tag = randomUUID().slice(0, 6);
    const row = await kit.prisma.discipline.create({ data: { code: `RC-${tag}`, name: `Race ${tag}`, competitorKind, genderRule: 'OPEN' } });
    disciplineIds.push(row.id);
    return row;
  };

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    await kit.prisma.subEvent.deleteMany({ where: { disciplineId: { in: disciplineIds } } });
    await kit.prisma.rankingList.deleteMany({ where: { id: { in: rankingListIds } } });
    await kit.prisma.discipline.deleteMany({ where: { id: { in: disciplineIds } } });
    await cleanupTeamWorlds(kit, worlds);
    await kit.close();
  }, 120_000);

  describe('discipline kind change against a concurrent sub-event insert', () => {
    it('a sub-event inserted but not yet committed makes the kind change wait, then refuse with 409 DISCIPLINE_IN_USE', async () => {
      const w = await world();
      const discipline = await freeDiscipline('TEAM');
      const matchFormat = await kit.prisma.matchFormat.findFirstOrThrow();
      await withHeldTransaction(
        kit.prisma,
        async (tx) => {
          await tx.subEvent.create({ data: { eventId: w.eventId, disciplineId: discipline.id, code: discipline.code, format: 'KNOCKOUT', matchFormatId: matchFormat.id } });
        },
        async (holderPid, release) => {
          const patch = kit.write('patch', `${API}/disciplines/${discipline.id}`, admin, { competitorKind: 'DOUBLES' }).then((res) => res);
          await waitUntilBlockedBy(kit.prisma, holderPid);
          release();
          const res = await patch;
          expect([res.status, res.body.error?.code]).toEqual([409, 'DISCIPLINE_IN_USE']);
        },
      );
      expect((await kit.prisma.discipline.findUniqueOrThrow({ where: { id: discipline.id } })).competitorKind).toBe('TEAM');
    }, 60_000);

    it('a kind change in flight makes a sub-event create wait, then apply the new kind (TEAM -> 422 TEAM_FORMAT_REQUIRED)', async () => {
      const w = await world();
      const discipline = await freeDiscipline('SINGLES');
      await withHeldTransaction(
        kit.prisma,
        async (tx) => {
          await lockDisciplineForKindChange(tx, discipline.id);
          await tx.discipline.update({ where: { id: discipline.id }, data: { competitorKind: 'TEAM' } });
        },
        async (holderPid, release) => {
          const create = kit.write('post', `${API}/events/${w.eventId}/sub-events`, admin, { disciplineId: discipline.id, format: 'KNOCKOUT' }).then((res) => res);
          await waitUntilBlockedBy(kit.prisma, holderPid);
          release();
          const res = await create;
          expect([res.status, res.body.error?.code]).toEqual([422, 'TEAM_FORMAT_REQUIRED']);
        },
      );
      expect(await kit.prisma.subEvent.count({ where: { disciplineId: discipline.id } })).toBe(0);
    }, 60_000);

    it('a kind change in flight also re-checks the ranking list: a singles list on a discipline turned doubles is refused, nothing is created', async () => {
      const w = await world();
      const discipline = await freeDiscipline('SINGLES');
      const list = await kit.prisma.rankingList.create({ data: { code: `RL-${w.tag}`, name: `Race list ${w.tag}`, competitorKind: 'SINGLES', genderRule: 'OPEN', validityDays: 365 } });
      rankingListIds.push(list.id);
      await withHeldTransaction(
        kit.prisma,
        async (tx) => {
          await lockDisciplineForKindChange(tx, discipline.id);
          await tx.discipline.update({ where: { id: discipline.id }, data: { competitorKind: 'DOUBLES' } });
        },
        async (holderPid, release) => {
          const create = kit.write('post', `${API}/events/${w.eventId}/sub-events`, admin, { disciplineId: discipline.id, format: 'KNOCKOUT', rankingListId: list.id }).then((res) => res);
          await waitUntilBlockedBy(kit.prisma, holderPid);
          release();
          const res = await create;
          expect(res.status).not.toBe(201);
          expect(res.body.error?.fields).toHaveProperty('rankingListId');
        },
      );
      expect(await kit.prisma.subEvent.count({ where: { disciplineId: discipline.id } })).toBe(0);
    }, 60_000);
  });

  it('replacing a team in one draw clears only that draw line-ups; a started rubber in the other draw does not refuse', async () => {
    const w = await world();
    const tie = await teamTie(kit, admin, w, 3);
    const [teamA] = tie.teams;
    const third = await createTeamEntry(kit.prisma, w.subEventId, `Thứ ba ${w.tag}`, await createTeamPlayers(kit, w, 3));
    const other = await seedSecondDrawTie(kit, { subEventId: w.subEventId, eventId: w.eventId, side1EntryId: teamA!.entryId, side2EntryId: third.entryId });
    expect(other.drawId).not.toBe(tie.drawId);

    const [memberA] = (await kit.prisma.teamMember.findMany({ where: { teamId: teamA!.teamId }, orderBy: { playerId: 'asc' } })).map((m) => m.playerId);
    const ownSide = tie.match.side1EntryId === teamA!.entryId ? 1 : 2;
    await seedLineup(kit.prisma, tie.match.id, ownSide, { [ownSide === 1 ? 'A' : 'X']: memberA! });
    await seedRubber(kit.prisma, tie.match.id, 1);
    await seedLineup(kit.prisma, other.match.id, 1, { A: memberA! });
    await seedRubber(kit.prisma, other.match.id, 1, { status: 'LIVE', startedAt: new Date() });

    const spare = await createTeamEntry(kit.prisma, w.subEventId, `Dự bị ${w.tag}`, await createTeamPlayers(kit, w, 3));
    const position = await kit.prisma.bracketPosition.findFirstOrThrow({ where: { drawId: tie.drawId, entryId: teamA!.entryId } });
    const draw = await kit.prisma.draw.findUniqueOrThrow({ where: { id: tie.drawId } });
    const res = await kit.write('post', `${API}/draws/${tie.drawId}/replace-entry`, admin, { positionId: position.id, newEntryId: spare.entryId, reason: REASON, expectedVersion: draw.version });
    expect([res.status, res.body.error?.code]).toEqual([200, undefined]);

    expect(await kit.prisma.teamTieLineup.count({ where: { matchId: tie.match.id } })).toBe(0);
    expect(await kit.prisma.teamRubber.count({ where: { matchId: tie.match.id } })).toBe(0);
    expect(await kit.prisma.teamTieLineup.count({ where: { matchId: other.match.id } })).toBe(1);
    expect((await kit.prisma.teamRubber.findMany({ where: { matchId: other.match.id } })).map((r) => r.status)).toEqual(['LIVE']);
    expect((await kit.prisma.match.findUniqueOrThrow({ where: { id: other.match.id } })).side1EntryId).toBe(teamA!.entryId);
  }, 60_000);

  it('pins the public cache tags of the five team routes', () => {
    expect(ROUTE_TAG_RULES[ROUTES.create]).toEqual({ tags: ['entry.create'] });
    expect(ROUTE_TAG_RULES[ROUTES.rename]).toEqual({ tags: ['team.update'] });
    for (const route of [ROUTES.addMember, ROUTES.removeMember, ROUTES.captain]) expect(ROUTE_TAG_RULES[route], route).toEqual({ tags: ['entry.update'] });
  });

  it('team routes need tournaments.update: ADMIN passes; RESULTS_OPERATOR, CHIEF_REFEREE and UMPIRE get 403 and change nothing', async () => {
    const w = await world();
    const [first, second] = await createTeamPlayers(kit, w, 2);
    const entry = (await kit.write('post', `${API}/sub-events/${w.subEventId}/team-entries`, admin, { name: `Phân quyền ${w.tag}` }).expect(201)).body.data;
    await kit.write('post', `${API}/entries/${entry.id}/team-members`, admin, { playerId: first }).expect(201);
    const members = () => kit.prisma.teamMember.count({ where: { teamId: entry.team.id } });
    for (const role of ['RESULTS_OPERATOR', 'CHIEF_REFEREE', 'UMPIRE'] as const) {
      const cookie = await kit.signIn(await kit.createUser({ role }));
      const requests = [
        () => kit.write('post', `${API}/sub-events/${w.subEventId}/team-entries`, cookie, { name: `Cấm ${w.tag}` }),
        () => kit.write('patch', `${API}/entries/${entry.id}/team`, cookie, { name: `Cấm đổi ${w.tag}` }),
        () => kit.write('post', `${API}/entries/${entry.id}/team-members`, cookie, { playerId: second }),
        () => kit.write('delete', `${API}/entries/${entry.id}/team-members/${first}`, cookie),
        () => kit.write('put', `${API}/entries/${entry.id}/team-captain`, cookie, { playerId: first }),
      ];
      const statuses = [];
      for (const send of requests) statuses.push((await send()).status);
      expect(statuses, role).toEqual([403, 403, 403, 403, 403]);
    }
    expect(await members()).toBe(1);
    expect((await kit.prisma.team.findUniqueOrThrow({ where: { id: entry.team.id } })).name).toBe(`Phân quyền ${w.tag}`);

    await kit.write('put', `${API}/entries/${entry.id}/team-captain`, admin, { playerId: first }).expect(200);
    await kit.write('patch', `${API}/entries/${entry.id}/team`, admin, { name: `Đổi ${w.tag}` }).expect(200);
    await kit.write('post', `${API}/entries/${entry.id}/team-members`, admin, { playerId: second }).expect(201);
    await kit.write('delete', `${API}/entries/${entry.id}/team-members/${second}`, admin).expect(200);
  }, 60_000);
});
