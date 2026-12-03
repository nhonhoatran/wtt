import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { cleanupTeamWorlds, createTeamPlayers, seedLineup, seedRubber, teamSubEvent, teamTie, type TeamWorld } from './support/team-fixtures.js';

type Member = { playerId: string; isCaptain: boolean; hasPlayed: boolean };

describe('team entries and rosters (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let operator: string;
  let world: TeamWorld;
  const worlds: TeamWorld[] = [];
  const createTeam = (body: object, cookie = admin) => kit.write('post', `${API}/sub-events/${world.subEventId}/team-entries`, cookie, body);
  const addMember = (entryId: string, body: object, cookie = admin) => kit.write('post', `${API}/entries/${entryId}/team-members`, cookie, body);
  const removeMember = (entryId: string, playerId: string, cookie = admin) => kit.write('delete', `${API}/entries/${entryId}/team-members/${playerId}`, cookie);
  const setCaptain = (entryId: string, playerId: string | null, cookie = admin) => kit.write('put', `${API}/entries/${entryId}/team-captain`, cookie, { playerId });
  const teamWith = async (name: string, size: number) => {
    const entry = (await createTeam({ name }).expect(201)).body.data;
    const ids = await createTeamPlayers(kit, world, size);
    for (const playerId of ids) await addMember(entry.id, { playerId }).expect(201);
    return { entry, ids };
  };

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const user = await kit.createUser({ role: 'ADMIN' });
    admin = await kit.signIn(user);
    await kit.write('post', '/api/v1/auth/step-up', admin, { password: user.password }).expect(200);
    operator = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
    world = await teamSubEvent(kit, 'FIVE_SINGLES');
    worlds.push(world);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    const playerIds = worlds.flatMap((w) => w.playerIds);
    await kit.prisma.eventCheckIn.deleteMany({ where: { playerId: { in: playerIds } } });
    await kit.prisma.player.updateMany({ where: { id: { in: playerIds } }, data: { mergedIntoId: null } });
    await cleanupTeamWorlds(kit, worlds);
    await kit.close();
  }, 120_000);

  it('creates a team entry with a unique slug, "-2" for the same name', async () => {
    const name = `Đội Hà Nội ${world.tag}`;
    const first = await createTeam({ name, club: 'CLB Hà Nội' }).expect(201);
    expect(first.body.data).toMatchObject({
      subEventId: world.subEventId,
      status: 'CONFIRMED',
      competitor: { type: 'TEAM', displayName: name, players: [] },
      team: { name, club: 'CLB Hà Nội', captainPlayerId: null, members: [], slug: `doi-ha-noi-${world.tag}` },
    });
    const second = await createTeam({ name }).expect(201);
    expect(second.body.data.team.slug).toBe(`doi-ha-noi-${world.tag}-2`);
    expect(await kit.prisma.auditLog.count({ where: { entityId: first.body.data.id, action: 'entry.create' } })).toBe(1);
  });

  it('fills a roster, sets a captain, renames the team and clears the captain on removal', async () => {
    const { entry, ids } = await teamWith(`Roster ${world.tag}`, 3);
    const captain = await setCaptain(entry.id, ids[1]!).expect(200);
    expect(captain.body.data.captainPlayerId).toBe(ids[1]);
    expect(captain.body.data.members.map((m: Member) => [m.playerId, m.isCaptain, m.hasPlayed])).toEqual(ids.map((id) => [id, id === ids[1], false]));
    const [outsider] = await createTeamPlayers(kit, world, 1);
    expect((await setCaptain(entry.id, outsider!).expect(422)).body.error).toMatchObject({ code: 'VALIDATION_FAILED', fields: { playerId: expect.any(String) } });

    const name = `Renamed ${world.tag}`;
    const renamed = await kit.write('patch', `${API}/entries/${entry.id}/team`, admin, { name, club: 'CLB Mới' }).expect(200);
    expect(renamed.body.data).toMatchObject({ competitor: { displayName: name }, team: { name, club: 'CLB Mới', slug: entry.team.slug } });
    expect(renamed.body.data.competitor.players.map((p: { id: string }) => p.id)).toEqual(ids);

    const removed = await removeMember(entry.id, ids[1]!).expect(200);
    expect(removed.body.data).toMatchObject({ captainPlayerId: null });
    expect(removed.body.data.members).toHaveLength(2);
    const actions = await kit.prisma.auditLog.findMany({ where: { entityId: entry.team.id }, select: { action: true } });
    expect(actions.map((a) => a.action).sort()).toEqual(['team.captain.set', 'team.member.add', 'team.member.add', 'team.member.add', 'team.member.remove', 'team.update']);
  });

  it('refuses a member past the preset maximum and a player already in another team', async () => {
    const { entry, ids } = await teamWith(`Full ${world.tag}`, 5);
    const [extra] = await createTeamPlayers(kit, world, 1);
    expect((await addMember(entry.id, { playerId: extra }).expect(409)).body.error.code).toBe('TEAM_FULL');
    const other = (await createTeam({ name: `Other ${world.tag}` }).expect(201)).body.data;
    expect((await addMember(other.id, { playerId: ids[0] }).expect(409)).body.error.code).toBe('TEAM_MEMBER_TAKEN');
  });

  it('lets exactly one of two concurrent adds through at max - 1', async () => {
    const { entry } = await teamWith(`Race ${world.tag}`, 4);
    const [p, q] = await createTeamPlayers(kit, world, 2);
    const results = await Promise.all([addMember(entry.id, { playerId: p }), addMember(entry.id, { playerId: q })]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await kit.prisma.teamMember.count({ where: { team: { competitor: { entries: { some: { id: entry.id } } } } } })).toBe(5);
  });

  it('refuses a woman in a MEN team, then accepts her with an ADMIN override reason', async () => {
    const entry = (await createTeam({ name: `Gender ${world.tag}` }).expect(201)).body.data;
    const [woman] = await createTeamPlayers(kit, world, 1, 'FEMALE');
    const refused = await addMember(entry.id, { playerId: woman }).expect(422);
    expect(refused.body.error).toMatchObject({ code: 'TEAM_MEMBER_NOT_ELIGIBLE', issues: [{ code: 'GENDER', playerId: woman }] });
    await addMember(entry.id, { playerId: woman, overrideReason: 'Thiếu VĐV nam' }).expect(201);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: entry.team.id, action: 'team.member.add' } });
    expect(audit.reason).toBe('Thiếu VĐV nam');
  });

  it('refuses removing a member who is in the line-up of a started tie and marks them hasPlayed', async () => {
    const tieWorld = await teamSubEvent(kit, 'FIVE_SINGLES');
    worlds.push(tieWorld);
    const tie = await teamTie(kit, admin, tieWorld, 3);
    const team = tie.teams[0]!;
    const side = tie.match.side1EntryId === team.entryId ? 1 : 2;
    const members = await kit.prisma.teamMember.findMany({ where: { teamId: team.teamId }, orderBy: { playerId: 'asc' } });
    const [played, idle] = [members[0]!.playerId, members[1]!.playerId];
    await seedLineup(kit.prisma, tie.match.id, side, side === 1 ? { A: played } : { X: played });
    await seedRubber(kit.prisma, tie.match.id, 1, { status: 'LIVE', startedAt: new Date() });

    expect((await removeMember(team.entryId, played).expect(409)).body.error.code).toBe('TEAM_MEMBER_HAS_PLAYED');
    await removeMember(team.entryId, idle).expect(200);
    const list = await kit.get(`${API}/sub-events/${tieWorld.subEventId}/entries`, admin).expect(200);
    const view = list.body.data.find((e: { id: string }) => e.id === team.entryId);
    expect(view.team.members.map((m: Member) => [m.playerId, m.hasPlayed])).toEqual([[played, true], [members[2]!.playerId, false]]);
  });

  it('merging players moves memberships, line-up slots and the captaincy (one row when both are in the team)', async () => {
    const { entry, ids } = await teamWith(`Merge ${world.tag}`, 3);
    await setCaptain(entry.id, ids[0]!).expect(200);
    const [outsider] = await createTeamPlayers(kit, world, 1);
    const preview = await kit.get(`${API}/players/merge/preview?targetId=${outsider}&sourceId=${ids[0]}`, admin).expect(200);
    expect(preview.body.data).toMatchObject({ canMerge: true, counts: { teams: 1 } });
    const merge = (targetId: string, sourceId: string) => kit.write('post', `${API}/players/merge`, admin, { targetId, sourceId, reason: 'Trùng hồ sơ đội' });
    expect((await merge(outsider!, ids[0]!).expect(200)).body.data).toMatchObject({ movedTeams: 1 });
    await merge(ids[1]!, ids[2]!).expect(200);
    const team = await kit.prisma.team.findUniqueOrThrow({ where: { id: entry.team.id }, include: { members: true } });
    expect(team.captainPlayerId).toBe(outsider);
    expect(team.members.map((m) => m.playerId).sort()).toEqual([outsider, ids[1]].sort());
  });

  it('a member is found in event players, gets an overview with the team entry and can check in', async () => {
    const { entry, ids } = await teamWith(`Desk ${world.tag}`, 3);
    const base = `${API}/events/${world.eventId}/players`;
    const search = await kit.get(`${base}?q=${encodeURIComponent(`Team Player ${world.tag}`)}`, admin).expect(200);
    expect(search.body.data.map((p: { id: string }) => p.id)).toContain(ids[0]);
    const overview = await kit.get(`${base}/${ids[0]}`, admin).expect(200);
    const row = overview.body.data.entries.find((e: { id: string }) => e.id === entry.id);
    expect(row).toMatchObject({ type: 'TEAM', displayName: `Desk ${world.tag}` });
    expect(row.players.map((p: { id: string }) => p.id)).toEqual(ids);
    const checked = await kit.write('post', `${base}/${ids[0]}/check-in`, admin, { present: true }).expect(200);
    expect(checked.body.data.checkIn).not.toBeNull();
  });

  it('the entries export lists a team with its members', async () => {
    const { ids } = await teamWith(`Export ${world.tag}`, 2);
    const names = await kit.prisma.player.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } });
    const chunks: Buffer[] = [];
    const parse = (res: NodeJS.ReadableStream, done: (error: Error | null, body?: Buffer) => void) => {
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    };
    const res = await kit.http.get(`${API}/exports/entries?eventId=${world.eventId}`).set('Cookie', admin).buffer(true).parse(parse as never).expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as never);
    const rows = workbook.worksheets[0]!.getSheetValues().filter(Boolean) as unknown[][];
    const row = rows.find((cells) => cells[3] === `Export ${world.tag}`);
    expect(row?.[8]).toBe(ids.map((id) => names.find((p) => p.id === id)!.fullName).join(', '));
  });

  it('RESULTS_OPERATOR gets 403 on every roster write', async () => {
    const { entry, ids } = await teamWith(`Guard ${world.tag}`, 1);
    await createTeam({ name: `Nope ${world.tag}` }, operator).expect(403);
    await kit.write('patch', `${API}/entries/${entry.id}/team`, operator, { name: 'Nope' }).expect(403);
    await addMember(entry.id, { playerId: ids[0] }, operator).expect(403);
    await removeMember(entry.id, ids[0]!, operator).expect(403);
    await setCaptain(entry.id, ids[0]!, operator).expect(403);
  });
});
