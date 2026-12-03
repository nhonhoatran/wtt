import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { cleanupTeamWorlds, createTeamEntry, createTeamPlayers, seedLineup, seedRubber, teamSubEvent, teamTie, type TeamWorld } from './support/team-fixtures.js';

const SLUG = /^[A-Za-z0-9_-]{1,128}$/;
const REASON = 'Đội rút khỏi giải đấu';

describe('team slugs and stale tie rows (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  const worlds: TeamWorld[] = [];

  /** A published tie of two 3-player teams; `own` = side of teams[0]. */
  const tieWorld = async () => {
    const world = await teamSubEvent(kit, 'FIVE_SINGLES');
    worlds.push(world);
    const tie = await teamTie(kit, admin, world, 3);
    const own = tie.match.side1EntryId === tie.teams[0]!.entryId ? 1 : 2;
    const members = async (index: number) =>
      (await kit.prisma.teamMember.findMany({ where: { teamId: tie.teams[index]!.teamId }, orderBy: { playerId: 'asc' } })).map((m) => m.playerId);
    return { world, tie, own: own as 1 | 2, other: (3 - own) as 1 | 2, members };
  };
  const lineupOf = (matchId: string) => kit.prisma.teamTieLineup.findMany({ where: { matchId }, orderBy: [{ side: 'asc' }, { slot: 'asc' }], select: { side: true, slot: true } });
  const rubbers = (matchId: string) => kit.prisma.teamRubber.count({ where: { matchId } });
  const slots = (side: 1 | 2): [string, string] => (side === 1 ? ['A', 'B'] : ['X', 'Y']);
  const drawVersion = async (drawId: string) => (await kit.prisma.draw.findUniqueOrThrow({ where: { id: drawId } })).version;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    await cleanupTeamWorlds(kit, worlds);
    await kit.close();
  }, 120_000);

  it('team slugs are plain ASCII within [A-Za-z0-9_-]{1,128}', async () => {
    const world = await teamSubEvent(kit, 'FIVE_SINGLES');
    worlds.push(world);
    const create = (name: string) => kit.write('post', `${API}/sub-events/${world.subEventId}/team-entries`, admin, { name }).expect(201);
    const accented = (await create(`Đội Ưu Tú #1 — Hà Nội! ${world.tag}`)).body.data.team.slug;
    expect(accented).toBe(`doi-uu-tu-1-ha-noi-${world.tag}`);
    const long = (await create(`${'Đồng Đội Rất Dài '.repeat(7)}${world.tag}`.slice(0, 120))).body.data.team.slug;
    const symbols = (await create('★★★')).body.data.team.slug;
    for (const slug of [accented, long, symbols]) expect(slug).toMatch(SLUG);
  });

  it('removing a member drops their slots in unstarted ties, and the blank rubbers once no line-up is left', async () => {
    const { tie, own, members } = await tieWorld();
    const [m0, m1, m2] = await members(0);
    const [a, b] = slots(own);
    await seedLineup(kit.prisma, tie.match.id, own, { [a]: m0!, [b]: m1! });
    await seedRubber(kit.prisma, tie.match.id, 1);
    const remove = (playerId: string) => kit.write('delete', `${API}/entries/${tie.teams[0]!.entryId}/team-members/${playerId}`, admin).expect(200);
    const version = async () => (await kit.prisma.match.findUniqueOrThrow({ where: { id: tie.match.id } })).version;
    const before = await version();
    await remove(m0!);
    expect(await lineupOf(tie.match.id)).toEqual([{ side: own, slot: b }]);
    expect(await rubbers(tie.match.id)).toBe(1);
    // An open score drawer holding the old version must reload the line-up.
    expect(await version()).toBe(before + 1);
    await remove(m2!);
    expect(await version()).toBe(before + 1);
    await remove(m1!);
    expect(await lineupOf(tie.match.id)).toEqual([]);
    expect(await rubbers(tie.match.id)).toBe(0);
  });

  it('withdrawing a team from a published draw drops its line-up of an unstarted tie', async () => {
    const { tie, own, other, members } = await tieWorld();
    await seedLineup(kit.prisma, tie.match.id, own, { [slots(own)[0]]: (await members(0))[0]! });
    await seedLineup(kit.prisma, tie.match.id, other, { [slots(other)[0]]: (await members(1))[0]! });
    await seedRubber(kit.prisma, tie.match.id, 1);
    const body = { entryId: tie.teams[0]!.entryId, reason: REASON, expectedVersion: await drawVersion(tie.drawId) };
    await kit.write('post', `${API}/draws/${tie.drawId}/withdraw-entry`, admin, body).expect(200);
    expect((await lineupOf(tie.match.id)).map((row) => row.side)).toEqual([other]);
    expect(await rubbers(tie.match.id)).toBe(1);
  });

  it('replacing a team in a draw clears its unstarted line-up, and is refused once a rubber started', async () => {
    const { world, tie, own, members } = await tieWorld();
    await seedLineup(kit.prisma, tie.match.id, own, { [slots(own)[0]]: (await members(0))[0]! });
    await seedRubber(kit.prisma, tie.match.id, 1);
    const spare = await createTeamEntry(kit.prisma, world.subEventId, `Dự bị ${world.tag}`, await createTeamPlayers(kit, world, 3));
    const position = await kit.prisma.bracketPosition.findFirstOrThrow({ where: { drawId: tie.drawId, entryId: tie.teams[0]!.entryId } });
    const replace = async () =>
      kit.write('post', `${API}/draws/${tie.drawId}/replace-entry`, admin, { positionId: position.id, newEntryId: spare.entryId, reason: REASON, expectedVersion: await drawVersion(tie.drawId) });

    await kit.prisma.teamRubber.updateMany({ where: { matchId: tie.match.id }, data: { status: 'LIVE', startedAt: new Date() } });
    const refused = await replace();
    expect([refused.status, refused.body.error.code]).toEqual([409, 'POSITION_ALREADY_PLAYED']);
    await kit.prisma.teamRubber.updateMany({ where: { matchId: tie.match.id }, data: { status: 'SCHEDULED', startedAt: null } });
    expect((await replace()).status).toBe(200);
    expect(await lineupOf(tie.match.id)).toEqual([]);
    expect(await rubbers(tie.match.id)).toBe(0);
  });
});
