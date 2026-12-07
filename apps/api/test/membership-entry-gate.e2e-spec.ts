import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { MembershipGateKit } from './support/membership-gate-kit.js';

describe('membership entry gate: manual add, re-confirm and doubles (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let fx: Fixtures;
  let gate: MembershipGateKit;
  const man = (label: string) => createPlayer(kit, admin, fx, { fullName: `Gate ${label} ${fx.tag}`, gender: 'MALE' });
  const add = (code: string, playerIds: string[], extra: object = {}) => kit.write('post', `${API}/sub-events/${fx.subEvents[code]}/entries`, admin, { playerIds, ...extra });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const user = await kit.createUser({ role: 'ADMIN' });
    admin = await kit.signIn(user);
    await kit.write('post', '/api/v1/auth/step-up', admin, { password: user.password }).expect(200);
    fx = await createEventFixtures(kit, admin, ['MS', 'MD']);
    gate = new MembershipGateKit(kit.prisma, fx.eventId);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    await gate.reset();
    await cleanupFixtures(kit, fx);
    await kit.close();
  }, 60_000);

  it('switch off (default): an entry without membership is created exactly as before', async () => {
    await gate.setSwitch(false);
    await add('MS', [(await man('off')).id]).expect(201);
  });

  it('switch on: refuses a player without membership with MEMBERSHIP_REQUIRED, ADMIN override cannot bypass it', async () => {
    await gate.setSwitch(true);
    const p = await man('none');
    const res = await add('MS', [p.id]).expect(422);
    expect(res.body.error).toMatchObject({ code: 'ENTRY_INELIGIBLE', issues: [{ code: 'MEMBERSHIP_REQUIRED', playerId: p.id, overridable: false }] });
    expect(res.body.error.message).toContain(`chưa có hội viên năm ${await gate.year()}`);
    await add('MS', [p.id], { overrideReason: 'BTC đặc cách' }).expect(422);
    expect(await kit.prisma.entry.count({ where: { subEventId: fx.subEvents.MS, competitor: { playerId: p.id } } })).toBe(0);
  });

  it('accepts PAID and WAIVED, refuses PENDING and another year', async () => {
    await gate.setSwitch(true);
    const [paid, waived, pending, other] = [await man('paid'), await man('waived'), await man('pending'), await man('other')];
    await gate.give(paid.id, 'PAID');
    await gate.give(waived.id, 'WAIVED');
    await gate.give(pending.id, 'PENDING');
    await gate.give(other.id, 'PAID', (await gate.year()) - 1);
    await add('MS', [paid.id]).expect(201);
    await add('MS', [waived.id]).expect(201);
    await add('MS', [pending.id]).expect(422);
    await add('MS', [other.id]).expect(422);
  });

  it('uses the year of the event start date', async () => {
    await gate.setSwitch(true);
    const p = await man('year');
    await kit.prisma.event.update({ where: { id: fx.eventId }, data: { startDate: new Date('2027-01-01'), endDate: new Date('2027-01-02') } });
    await gate.give(p.id, 'PAID', 2027);
    await add('MS', [p.id]).expect(201);
    await kit.prisma.event.update({ where: { id: fx.eventId }, data: { startDate: new Date('2099-05-01'), endDate: new Date('2099-05-02') } });
  });

  it('doubles: names only the partner who has no membership', async () => {
    await gate.setSwitch(true);
    const [a, b] = [await man('da'), await man('db')];
    await gate.give(a.id, 'PAID');
    const res = await add('MD', [a.id, b.id]).expect(422);
    expect(res.body.error.issues).toHaveLength(1);
    expect(res.body.error.issues[0]).toMatchObject({ code: 'MEMBERSHIP_REQUIRED', playerId: b.id });
    expect(res.body.error.message).toContain(b.fullName);
    await gate.give(b.id, 'WAIVED');
    await add('MD', [a.id, b.id]).expect(201);
  });

  it('re-confirming a withdrawn entry is checked; existing entries are not re-checked when the switch turns on', async () => {
    await gate.setSwitch(false);
    const p = await man('back');
    const entry = (await add('MS', [p.id]).expect(201)).body.data;
    await kit.write('patch', `${API}/entries/${entry.id}`, admin, { status: 'WITHDRAWN' }).expect(200);
    await gate.setSwitch(true);
    const refused = await kit.write('patch', `${API}/entries/${entry.id}`, admin, { status: 'CONFIRMED' }).expect(422);
    expect(refused.body.error.issues[0].code).toBe('MEMBERSHIP_REQUIRED');
    await gate.give(p.id, 'PAID');
    await kit.write('patch', `${API}/entries/${entry.id}`, admin, { status: 'CONFIRMED' }).expect(200);
  });
});
