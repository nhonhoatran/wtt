import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { MembershipGateKit } from './support/membership-gate-kit.js';
import { cleanupTeamWorlds, createTeamPlayers, teamSubEvent, type TeamWorld } from './support/team-fixtures.js';

describe('membership entry gate: team roster (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let world: TeamWorld;
  let gate: MembershipGateKit;
  const addMember = (entryId: string, body: object) => kit.write('post', `${API}/entries/${entryId}/team-members`, admin, body);

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const user = await kit.createUser({ role: 'ADMIN' });
    admin = await kit.signIn(user);
    await kit.write('post', '/api/v1/auth/step-up', admin, { password: user.password }).expect(200);
    world = await teamSubEvent(kit, 'FIVE_SINGLES');
    gate = new MembershipGateKit(kit.prisma, world.eventId);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    await gate.reset();
    await cleanupTeamWorlds(kit, [world]);
    await kit.close();
  }, 120_000);

  it('adds a member only with a PAID/WAIVED membership when the switch is on, and ADMIN override cannot bypass it', async () => {
    const entry = (await kit.write('post', `${API}/sub-events/${world.subEventId}/team-entries`, admin, { name: `Gate team ${world.tag}` }).expect(201)).body.data;
    const [free, paid] = await createTeamPlayers(kit, world, 2);

    await gate.setSwitch(false);
    await addMember(entry.id, { playerId: free! }).expect(201);
    await kit.write('delete', `${API}/entries/${entry.id}/team-members/${free!}`, admin).expect(200);

    await gate.setSwitch(true);
    const refused = await addMember(entry.id, { playerId: free! }).expect(422);
    expect(refused.body.error).toMatchObject({ code: 'TEAM_MEMBER_NOT_ELIGIBLE', issues: [{ code: 'MEMBERSHIP_REQUIRED', playerId: free!, overridable: false }] });
    await addMember(entry.id, { playerId: free!, overrideReason: 'BTC đặc cách' }).expect(422);

    await gate.give(paid!, 'WAIVED');
    await addMember(entry.id, { playerId: paid! }).expect(201);
    expect(await kit.prisma.teamMember.count({ where: { team: { competitor: { entries: { some: { id: entry.id } } } } } })).toBe(1);
  });

  it('re-confirming a withdrawn team checks every member (not overridable)', async () => {
    await gate.setSwitch(false);
    const entry = (await kit.write('post', `${API}/sub-events/${world.subEventId}/team-entries`, admin, { name: `Gate back ${world.tag}` }).expect(201)).body.data;
    const [a, b] = await createTeamPlayers(kit, world, 2);
    await addMember(entry.id, { playerId: a! }).expect(201);
    await addMember(entry.id, { playerId: b! }).expect(201);
    const patch = (body: object) => kit.write('patch', `${API}/entries/${entry.id}`, admin, body);
    await patch({ status: 'WITHDRAWN' }).expect(200);

    await gate.setSwitch(true);
    await gate.give(a!, 'PAID');
    const refused = await patch({ status: 'CONFIRMED' }).expect(422);
    expect(refused.body.error).toMatchObject({ code: 'ENTRY_INELIGIBLE', issues: [{ code: 'MEMBERSHIP_REQUIRED', playerId: b!, overridable: false }] });
    await patch({ status: 'CONFIRMED', overrideReason: 'BTC đặc cách' }).expect(422);
    await gate.give(b!, 'WAIVED');
    await patch({ status: 'CONFIRMED' }).expect(200);
  });
});
