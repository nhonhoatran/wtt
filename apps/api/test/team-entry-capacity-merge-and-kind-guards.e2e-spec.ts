import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { openRevalidateQueue, removeOwn, tagsSince } from './support/revalidate-queue-probe.js';
import { cleanupTeamWorlds, createTeamEntry, createTeamPlayers, seedLineup, teamSubEvent, teamTie, type TeamWorld } from './support/team-fixtures.js';

describe('team entries: capacity, re-confirm, merge, discipline kind and rename tags (real Postgres + Redis)', () => {
  let kit: AuthTestKit;
  let admin: string;
  const worlds: TeamWorld[] = [];
  const extraDisciplineIds: string[] = [];
  const startedAt = Date.now();
  const queue = openRevalidateQueue();
  const world = async (maxEntries?: number) => {
    const w = await teamSubEvent(kit, 'FIVE_SINGLES');
    worlds.push(w);
    if (maxEntries) await kit.prisma.subEvent.update({ where: { id: w.subEventId }, data: { maxEntries } });
    return w;
  };
  const createTeam = (w: TeamWorld, name: string) => kit.write('post', `${API}/sub-events/${w.subEventId}/team-entries`, admin, { name });
  const patchEntry = (entryId: string, body: object) => kit.write('patch', `${API}/entries/${entryId}`, admin, body);
  const merge = (targetId: string, sourceId: string) => kit.write('post', `${API}/players/merge`, admin, { targetId, sourceId, reason: 'Trùng hồ sơ đội' });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const user = await kit.createUser({ role: 'ADMIN' });
    admin = await kit.signIn(user);
    await kit.write('post', '/api/v1/auth/step-up', admin, { password: user.password }).expect(200);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    for (const w of worlds) await removeOwn(queue, startedAt, w.tag);
    await queue.close();
    await cleanupTeamWorlds(kit, worlds);
    await kit.prisma.discipline.deleteMany({ where: { id: { in: extraDisciplineIds } } });
    await kit.close();
  }, 120_000);

  it('a team entry counts against maxEntries (CAPACITY, same code as player entries)', async () => {
    const w = await world(2);
    await createTeam(w, `Một ${w.tag}`).expect(201);
    await createTeam(w, `Hai ${w.tag}`).expect(201);
    const full = await createTeam(w, `Ba ${w.tag}`).expect(422);
    expect(full.body.error).toMatchObject({ code: 'ENTRY_INELIGIBLE', issues: [{ code: 'CAPACITY' }] });
  });

  it('a withdrawn team can be re-confirmed; capacity needs an ADMIN override; a member taken meanwhile is refused', async () => {
    const w = await world(1);
    const first = (await createTeam(w, `Rút ${w.tag}`).expect(201)).body.data;
    await patchEntry(first.id, { status: 'WITHDRAWN' }).expect(200);
    expect((await patchEntry(first.id, { status: 'CONFIRMED' }).expect(200)).body.data.status).toBe('CONFIRMED');

    await patchEntry(first.id, { status: 'WITHDRAWN' }).expect(200);
    await createTeam(w, `Thay ${w.tag}`).expect(201);
    expect((await patchEntry(first.id, { status: 'CONFIRMED' }).expect(422)).body.error).toMatchObject({ code: 'ENTRY_INELIGIBLE', issues: [{ code: 'CAPACITY' }] });
    await patchEntry(first.id, { status: 'CONFIRMED', overrideReason: 'BTC mở thêm suất' }).expect(200);

    const [member] = await createTeamPlayers(kit, w, 1);
    await kit.prisma.teamMember.create({ data: { teamId: first.team.id, playerId: member! } });
    await patchEntry(first.id, { status: 'WITHDRAWN' }).expect(200);
    await createTeamEntry(kit.prisma, w.subEventId, `Chiếm ${w.tag}`, [member!]);
    const taken = await patchEntry(first.id, { status: 'CONFIRMED', overrideReason: 'BTC mở thêm suất' }).expect(409);
    expect(taken.body.error.code).toBe('TEAM_MEMBER_TAKEN');
  });

  it('refuses merging two teammates named in one tie line-up, and members of two teams of one sub-event', async () => {
    const w = await world();
    const tie = await teamTie(kit, admin, w, 3);
    const side = tie.match.side1EntryId === tie.teams[0]!.entryId ? 1 : 2;
    const members = async (index: number) => (await kit.prisma.teamMember.findMany({ where: { teamId: tie.teams[index]!.teamId }, orderBy: { playerId: 'asc' } })).map((m) => m.playerId);
    const [s, t] = await members(0);
    await seedLineup(kit.prisma, tie.match.id, side, side === 1 ? { A: s!, B: t! } : { X: s!, Y: t! });
    const preview = await kit.get(`${API}/players/merge/preview?targetId=${t}&sourceId=${s}`, admin).expect(200);
    expect(preview.body.data.conflicts.map((c: { code: string }) => c.code)).toEqual(['SAME_TIE_LINEUP']);
    expect((await merge(t!, s!).expect(409)).body.error.code).toBe('MERGE_CONFLICT');

    const [other] = await members(1);
    const cross = await kit.get(`${API}/players/merge/preview?targetId=${other}&sourceId=${s}`, admin).expect(200);
    expect(cross.body.data.conflicts.map((c: { code: string }) => c.code)).toContain('SAME_SUB_EVENT');
  });

  it("a discipline's kind cannot change while a sub-event uses it", async () => {
    const w = await world();
    const inUse = await kit.write('patch', `${API}/disciplines/${w.disciplineId}`, admin, { competitorKind: 'SINGLES' }).expect(409);
    expect(inUse.body.error).toMatchObject({ code: 'DISCIPLINE_IN_USE', fields: { competitorKind: expect.any(String) } });
    await kit.write('patch', `${API}/disciplines/${w.disciplineId}`, admin, { name: `Đồng đội đổi tên ${w.tag}` }).expect(200);
    const free = await kit.prisma.discipline.create({ data: { code: `FK-${w.tag}`, name: `Tự do ${w.tag}`, competitorKind: 'TEAM', genderRule: 'OPEN' } });
    extraDisciplineIds.push(free.id);
    await kit.write('patch', `${API}/disciplines/${free.id}`, admin, { competitorKind: 'DOUBLES' }).expect(200);
  });

  it('roster errors name the body field and a stale removal gets TEAM_MEMBER_NOT_FOUND', async () => {
    const w = await world();
    const entry = (await createTeam(w, `Sổ ${w.tag}`).expect(201)).body.data;
    const unknown = await kit.write('post', `${API}/entries/${entry.id}/team-members`, admin, { playerId: randomUUID() }).expect(422);
    expect(unknown.body.error.fields).toHaveProperty('playerId');
    const [outsider] = await createTeamPlayers(kit, w, 1);
    const stale = await kit.write('delete', `${API}/entries/${entry.id}/team-members/${outsider}`, admin).expect(404);
    expect(stale.body.error.code).toBe('TEAM_MEMBER_NOT_FOUND');
  });

  it('a rename refreshes the team page, the schedule and every tie page (team.update)', async () => {
    const w = await world();
    const tie = await teamTie(kit, admin, w, 3);
    const slug = (await kit.prisma.event.findUniqueOrThrow({ where: { id: w.eventId }, select: { slug: true } })).slug;
    const since = Date.now();
    await kit.write('patch', `${API}/entries/${tie.teams[0]!.entryId}/team`, admin, { name: `Đổi tên ${w.tag}` }).expect(200);
    const tags = await tagsSince(queue, since, w.tag);
    for (const tag of [`schedule-${slug}`, `match-${slug}-${tie.match.matchNo}`]) expect(tags.has(tag), tag).toBe(true);
  });
});
