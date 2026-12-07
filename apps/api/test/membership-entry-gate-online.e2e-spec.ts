import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_ACCOUNT_ROUTES } from '@kamito/shared';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { MembershipGateKit } from './support/membership-gate-kit.js';
import { cleanupAccountLinks, createClaim, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';

const R = PUBLIC_ACCOUNT_ROUTES;

describe('membership entry gate: online registration (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let admin: string;
  let fx: Fixtures;
  let gate: MembershipGateKit;
  const visitors: Visitor[] = [];
  const regIds: string[] = [];

  const owned = async (label: string) => {
    const v = await kit.visitor(label);
    visitors.push(v);
    const p = await createPlayer(kit.admin, admin, fx, { fullName: `Gate ${label} ${fx.tag}`, gender: 'MALE' });
    await createClaim(kit.prisma, { publicUserId: v.id, playerId: p.id, status: 'APPROVED' });
    return { v, p };
  };
  const submit = (v: Visitor, code: string, playerIds: string[], partner?: object) =>
    kit.post(R.registrations, { subEventId: fx.subEvents[code], playerIds, partner, locale: 'vi' }, v.cookie);
  const approve = (id: string, body: object = {}) => kit.admin.write('post', `${API}/registrations/${id}/approve`, admin, body);

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    admin = await kit.adminCookie();
    fx = await createEventFixtures(kit.admin, admin, ['MS', 'MD']);
    gate = new MembershipGateKit(kit.prisma, fx.eventId);
    await openEventForRegistration(kit.prisma, fx.eventId);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      await gate.reset();
      const rows = await kit.prisma.registration.findMany({ where: { registrantId: { in: visitors.map((x) => x.id) } }, select: { id: true } });
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: [...regIds, ...rows.map((r) => r.id)] } } });
      await cleanupAccountLinks(kit.prisma, { publicUserIds: visitors.map((x) => x.id) });
      const made = await kit.prisma.player.findMany({ where: { fullName: { contains: fx.tag } }, select: { id: true } });
      fx.playerIds.push(...made.map((p) => p.id));
      await cleanupFixtures(kit.admin, fx);
    } finally {
      await kit.close();
    }
  }, 60_000);

  it('submit: unchanged while off; on, a player without membership gets issue codes only (no names)', async () => {
    const { v, p } = await owned('s1');
    await gate.setSwitch(false);
    const ok = await submit(v, 'MS', [p.id]).expect(201);
    regIds.push(ok.body.data.id);
    await kit.post(R.cancel(ok.body.data.id), {}, v.cookie).expect(200);

    await gate.setSwitch(true);
    const refused = await submit(v, 'MS', [p.id]).expect(422);
    expect(refused.body.error).toMatchObject({ code: 'ENTRY_INELIGIBLE', issues: [{ code: 'MEMBERSHIP_REQUIRED' }] });
    expect(JSON.stringify(refused.body)).not.toContain(p.fullName);
    expect(refused.body.error.issues[0]).toEqual({ code: 'MEMBERSHIP_REQUIRED' });

    await gate.give(p.id, 'PAID');
    regIds.push((await submit(v, 'MS', [p.id]).expect(201)).body.data.id);
  });

  it('typed partner is skipped at submit; approving with a created partner profile is refused', async () => {
    const { v, p } = await owned('t1');
    await gate.setSwitch(true);
    await gate.give(p.id, 'WAIVED');
    const typed = { fullName: `Typed ${fx.tag}`, gender: 'MALE', birthDate: '2011-03-09', club: 'CLB', consent: true };
    const reg = (await submit(v, 'MD', [p.id], typed).expect(201)).body.data;
    regIds.push(reg.id);
    const refused = await approve(reg.id, { partner: { create: { fullName: `Typed ${fx.tag}`, gender: 'MALE', birthDate: '2011-03-09' } } }).expect(422);
    expect(refused.body.error).toMatchObject({ code: 'ENTRY_INELIGIBLE', issues: [{ code: 'MEMBERSHIP_REQUIRED' }] });
    expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: reg.id } })).status).toBe('PENDING');
    expect(await kit.prisma.entry.count({ where: { subEvent: { eventId: fx.eventId }, competitor: { pair: { playerAId: p.id } } } })).toBe(0);
  });

  it('approve re-checks: a membership undone after submit blocks the approval until it is paid again', async () => {
    const { v, p } = await owned('a1');
    await gate.setSwitch(true);
    await gate.give(p.id, 'PAID');
    const reg = (await submit(v, 'MS', [p.id]).expect(201)).body.data;
    regIds.push(reg.id);
    await kit.prisma.membership.deleteMany({ where: { playerId: p.id } });
    expect((await approve(reg.id).expect(422)).body.error.issues[0].code).toBe('MEMBERSHIP_REQUIRED');
    await gate.give(p.id, 'WAIVED');
    await approve(reg.id).expect(200);
  });
});
