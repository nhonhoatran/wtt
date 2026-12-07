import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { currentMembershipYear, PUBLIC_ACCOUNT_ROUTES } from '@kamito/shared';
import { API } from './support/entries-fixtures.js';
import { MembershipWorld } from './support/membership-world.js';
import { cleanupAccountLinks, createClaim } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { configureBankAccount } from './support/registration-payment-fixtures.js';

const R = PUBLIC_ACCOUNT_ROUTES;
const CODE = /^KMTHV[2-9A-HJKMNP-TV-Z]{6}$/;
const YEAR = currentMembershipYear(new Date(), 'Asia/Ho_Chi_Minh');

describe('visitor membership view and memo code (real Postgres)', () => {
  let kit: PublicAccountKit;
  let adminCookie: string;
  let world: MembershipWorld;
  let restoreBank: () => Promise<void>;
  const visitors: Visitor[] = [];

  const owner = async (label: string) => {
    const visitor = await kit.visitor(label);
    visitors.push(visitor);
    const player = await world.player(label);
    await createClaim(kit.prisma, { publicUserId: visitor.id, playerId: player.id, status: 'APPROVED' });
    return { visitor, playerId: player.id };
  };
  const request = (playerId: string, cookie: string) => kit.post(R.membershipPaymentCode(playerId), {}, cookie);
  type View = { status: string; code: string | null; transfer: { qrPayload: string } | null; canRequestCode: boolean; amountVnd: number };
  const mine = async (cookie: string) => (await kit.get(R.memberships, cookie).expect(200)).body.data as View[];

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    adminCookie = await kit.adminCookie();
    world = await MembershipWorld.start(kit.admin, adminCookie);
    restoreBank = await configureBankAccount(kit.prisma);
  }, 120_000);

  afterAll(async () => {
    try {
      await cleanupAccountLinks(kit.prisma, { publicUserIds: visitors.map((x) => x.id) });
      await world.close();
      await restoreBank();
    } finally {
      await kit.close();
    }
  }, 60_000);

  it('shows nothing and refuses a code while the fee is 0 and no row exists', async () => {
    await world.setFee(0);
    const { visitor, playerId } = await owner('zero');
    expect(await mine(visitor.cookie)).toEqual([]);
    expect((await request(playerId, visitor.cookie).expect(409)).body.error.code).toBe('PAYMENT_NOT_REQUIRED');
    expect(await kit.prisma.membership.count({ where: { playerId } })).toBe(0);
  });

  it('lists only owned players, issues one code per year, and builds the QR with amount and code', async () => {
    await world.setFee(100_000);
    const { visitor, playerId } = await owner('own1');
    const stranger = await world.player('stranger');
    const [view] = await mine(visitor.cookie);
    expect(await mine(visitor.cookie)).toHaveLength(1);
    expect(view).toMatchObject({ year: YEAR, status: 'NONE', amountVnd: 100_000, code: null, canRequestCode: true, transfer: null, player: { id: playerId } });
    expect(JSON.stringify(view)).not.toMatch(/cccd|birth|phone|email/i);

    const [first, second] = await Promise.all([request(playerId, visitor.cookie), request(playerId, visitor.cookie)]);
    expect([first.status, second.status]).toEqual([200, 200]);
    const code = first.body.data.code as string;
    expect(code).toMatch(CODE);
    expect(second.body.data.code).toBe(code);
    expect(first.body.data.transfer).toMatchObject({ bankName: 'Vietcombank', accountNumber: '0011001234567' });
    expect(first.body.data.transfer.qrPayload).toContain('5406100000');
    expect(first.body.data.transfer.qrPayload).toContain(code);

    const row = await kit.prisma.membership.findUniqueOrThrow({ where: { playerId_year: { playerId, year: YEAR } } });
    expect(row).toMatchObject({ status: 'PENDING', amountVnd: 100_000, paymentCode: code, confirmedById: null });
    const audits = await kit.prisma.auditLog.findMany({ where: { entityId: row.id, action: 'membership.code.create' } });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ actorType: 'PUBLIC_USER', actorId: visitor.id });

    // A later fee change never changes the amount the code was issued for.
    await world.setFee(200_000);
    const again = await request(playerId, visitor.cookie).expect(200);
    expect(again.body.data).toMatchObject({ code, amountVnd: 100_000, canRequestCode: false });
    expect((await mine(visitor.cookie))[0]).toMatchObject({ code, amountVnd: 100_000 });
    await world.setFee(100_000);

    // Someone else's profile is invisible: 404, nothing created.
    expect((await request(stranger.id, visitor.cookie).expect(404)).body.error.code).toBe('PLAYER_NOT_FOUND');
    expect(await kit.prisma.membership.count({ where: { playerId: stranger.id } })).toBe(0);
    await kit.post(R.membershipPaymentCode('not-a-uuid'), {}, visitor.cookie).expect(400);
  });

  it('PAID and WAIVED hide the transfer and refuse a new code; undo brings the same code back', async () => {
    await world.setFee(100_000);
    const { visitor, playerId } = await owner('paid1');
    const { body } = await request(playerId, visitor.cookie).expect(200);
    const admin = (path: string, payload: object) => kit.admin.write('post', `${API}/memberships/${path}`, adminCookie, payload);
    await admin('paid', { playerId, year: YEAR }).expect(200);
    expect((await mine(visitor.cookie))[0]).toMatchObject({ status: 'PAID', transfer: null, canRequestCode: false, code: body.data.code });
    expect((await request(playerId, visitor.cookie).expect(409)).body.error.code).toBe('PAYMENT_NOT_REQUIRED');
    await admin('undo', { playerId, year: YEAR }).expect(200);
    await admin('waive', { playerId, year: YEAR, note: 'Miễn phí năm nay' }).expect(200);
    expect((await mine(visitor.cookie))[0]).toMatchObject({ status: 'WAIVED', transfer: null });
    await admin('undo', { playerId, year: YEAR }).expect(200);
    const back = (await mine(visitor.cookie))[0]!;
    expect(back).toMatchObject({ status: 'PENDING', code: body.data.code });
    expect(back.transfer).not.toBeNull();
  });

  it('an admin undo without a code reads as "not paid" to the visitor', async () => {
    await world.setFee(100_000);
    const { visitor, playerId } = await owner('undo1');
    await kit.admin.write('post', `${API}/memberships/paid`, adminCookie, { playerId, year: YEAR }).expect(200);
    await kit.admin.write('post', `${API}/memberships/undo`, adminCookie, { playerId, year: YEAR }).expect(200);
    expect((await mine(visitor.cookie))[0]).toMatchObject({ status: 'NONE', code: null, canRequestCode: true });
  });

  it('fails closed without a bank account; needs a session; responses are no-store', async () => {
    await world.setFee(100_000);
    const { visitor, playerId } = await owner('nobank');
    await restoreBank();
    try {
      expect((await request(playerId, visitor.cookie).expect(409)).body.error.code).toBe('PAYMENT_UNAVAILABLE');
      expect((await mine(visitor.cookie))[0]).toMatchObject({ canRequestCode: false, transfer: null });
      expect(await kit.prisma.membership.count({ where: { playerId } })).toBe(0);
    } finally {
      restoreBank = await configureBankAccount(kit.prisma);
    }
    await kit.get(R.memberships).expect(401);
    await kit.post(R.membershipPaymentCode(playerId), {}).expect(401);
    const res = await kit.get(R.memberships, visitor.cookie).expect(200);
    expect(res.headers['cache-control']).toMatch(/no-store/);
  });
});
