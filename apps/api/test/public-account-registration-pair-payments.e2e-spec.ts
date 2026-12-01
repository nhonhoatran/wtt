import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_ACCOUNT_ROUTES } from '@kamito/shared';
import { cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { cleanupAccountLinks, createClaim, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { configureBankAccount, createAwaitingRegistration, setSubEventFee } from './support/registration-payment-fixtures.js';

const R = PUBLIC_ACCOUNT_ROUTES;
const MINUTE_MS = 60_000;

describe('pair pays once and overdue rows (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let adminCookie: string;
  let fx: Fixtures;
  let restoreBank: () => Promise<void>;
  const visitors: Visitor[] = [];

  const owner = async (label: string) => {
    const visitor = await kit.visitor(label);
    visitors.push(visitor);
    const player = await createPlayer(kit.admin, adminCookie, fx, { fullName: `${label} ${fx.tag}`, gender: 'MALE' });
    await kit.prisma.player.update({ where: { id: player.id }, data: { isPublicProfile: true } });
    await createClaim(kit.prisma, { publicUserId: visitor.id, playerId: player.id, status: 'APPROVED' });
    return { visitor, player };
  };
  const register = (visitor: Visitor, code: string, playerIds: string[]) =>
    kit.post(R.registrations, { subEventId: fx.subEvents[code], playerIds, locale: 'vi' }, visitor.cookie);
  const rowsFor = (playerId: string) => kit.prisma.registration.findMany({ where: { OR: [{ playerAId: playerId }, { playerBId: playerId }] } });

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    adminCookie = await kit.adminCookie();
    fx = await createEventFixtures(kit.admin, adminCookie);
    await openEventForRegistration(kit.prisma, fx.eventId);
    restoreBank = await configureBankAccount(kit.prisma);
    await setSubEventFee(kit.prisma, fx.subEvents.MD!, 150_000);
  }, 120_000);

  afterAll(async () => {
    try {
      const regs = await kit.prisma.registration.findMany({ where: { registrantId: { in: visitors.map((x) => x.id) } }, select: { id: true } });
      await cleanupAccountLinks(kit.prisma, { publicUserIds: visitors.map((x) => x.id) });
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: regs.map((r) => r.id) } } });
      await cleanupFixtures(kit.admin, fx);
      await restoreBank();
    } finally {
      await kit.close();
    }
  }, 60_000);

  it('creates one row, one fee and one code for a doubles submit with a fee', async () => {
    const a = await owner('pp1a');
    const b = await owner('pp1b');
    const res = await register(a.visitor, 'MD', [a.player.id, b.player.id]).expect(201);
    expect(res.body.data.payment).toMatchObject({ feeVnd: 150_000, state: 'AWAITING' });
    const rows = await rowsFor(a.player.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ feeVnd: 150_000, paymentCode: res.body.data.payment.code });
  });

  it('refuses the partner owner filing the same pair on a fee sub-event, with no second row or code', async () => {
    const a = await owner('pp2a');
    const b = await owner('pp2b');
    await register(a.visitor, 'MD', [a.player.id, b.player.id]).expect(201);
    const second = await register(b.visitor, 'MD', [a.player.id, b.player.id]).expect(409);
    expect(second.body.error.code).toBe('REGISTRATION_EXISTS');
    expect(await rowsFor(a.player.id)).toHaveLength(1);
    expect(await kit.prisma.registration.count({ where: { registrantId: b.visitor.id } })).toBe(0);
  });

  it('keeps the flagged duplicate on a free sub-event', async () => {
    const a = await owner('pp3a');
    const b = await owner('pp3b');
    await setSubEventFee(kit.prisma, fx.subEvents.MD!, 0);
    try {
      await register(a.visitor, 'MD', [a.player.id, b.player.id]).expect(201);
      await register(b.visitor, 'MD', [a.player.id, b.player.id]).expect(201);
    } finally {
      await setSubEventFee(kit.prisma, fx.subEvents.MD!, 150_000);
    }
    const rows = await rowsFor(a.player.id);
    expect(rows.map((row) => row.flags)).toEqual(expect.arrayContaining([[], [{ code: 'DUPLICATE_PENDING' }]]));
    expect(rows).toHaveLength(2);
  });

  it('shows no transfer block once the due time has passed', async () => {
    const a = await owner('pp4');
    const row = await createAwaitingRegistration(kit.prisma, {
      registrantId: a.visitor.id,
      subEventId: fx.subEvents.MS!,
      playerAId: a.player.id,
      dueAt: new Date(Date.now() - MINUTE_MS),
    });
    const listed = await kit.get(R.registrations, a.visitor.cookie).expect(200);
    expect(listed.body.data[0].payment).toMatchObject({ state: 'AWAITING', canUploadReceipt: false, transfer: null });
    expect(listed.body.data[0].id).toBe(row.id);
  });
});
