import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_ACCOUNT_ROUTES, paymentSettings } from '@kamito/shared';
import { API } from './support/entries-fixtures.js';
import { MembershipWorld } from './support/membership-world.js';
import { cleanupAccountLinks, createClaim, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { configureBankAccount, setSubEventFee } from './support/registration-payment-fixtures.js';

const R = PUBLIC_ACCOUNT_ROUTES;
const YEAR = 2032;

describe('memo prefix setting and membership merge (real Postgres)', () => {
  let kit: PublicAccountKit;
  let adminCookie: string;
  let world: MembershipWorld;
  let restoreBank: () => Promise<void>;
  const visitors: Visitor[] = [];

  const mark = (path: string, body: object) => kit.admin.write('post', `${API}/memberships/${path}`, adminCookie, body);
  const preview = (targetId: string, sourceId: string) => kit.admin.get(`${API}/players/merge/preview?targetId=${targetId}&sourceId=${sourceId}`, adminCookie);
  const merge = (targetId: string, sourceId: string) => kit.admin.write('post', `${API}/players/merge`, adminCookie, { targetId, sourceId, reason: 'Trùng hồ sơ' });
  const rowsOf = async (playerId: string) => (await kit.prisma.membership.findMany({ where: { playerId }, orderBy: { year: 'asc' } })).map((r) => [r.year, r.status]);
  const searchCode = (code: string) => kit.admin.get(`${API}/registrations?filter[code]=${encodeURIComponent(code)}`, adminCookie);

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    const admin = await kit.admin.createUser({ role: 'ADMIN' });
    adminCookie = await kit.admin.signIn(admin);
    await kit.admin.write('post', '/api/v1/auth/step-up', adminCookie, { password: admin.password }).expect(200);
    world = await MembershipWorld.start(kit.admin, adminCookie);
    await openEventForRegistration(kit.prisma, world.fx.eventId);
    await setSubEventFee(kit.prisma, world.fx.subEvents.MS!, 150_000);
    restoreBank = await configureBankAccount(kit.prisma);
  }, 120_000);

  afterAll(async () => {
    try {
      const ids = visitors.map((x) => x.id);
      const regs = await kit.prisma.registration.findMany({ where: { registrantId: { in: ids } }, select: { id: true } });
      await cleanupAccountLinks(kit.prisma, { publicUserIds: ids });
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: regs.map((r) => r.id) } } });
      await world.close();
      await restoreBank();
    } finally {
      await kit.close();
    }
  }, 60_000);

  it('a prefix change gives new codes the new prefix, while old codes are still found by the admin search', async () => {
    const register = async (label: string) => {
      const visitor = await kit.visitor(label);
      visitors.push(visitor);
      const player = await world.player(label);
      await kit.prisma.player.update({ where: { id: player.id }, data: { isPublicProfile: true } });
      await createClaim(kit.prisma, { publicUserId: visitor.id, playerId: player.id, status: 'APPROVED' });
      const res = await kit.post(R.registrations, { subEventId: world.fx.subEvents.MS, playerIds: [player.id], locale: 'vi' }, visitor.cookie).expect(201);
      return { code: res.body.data.payment.code as string, visitor, playerId: player.id };
    };
    const old = await register('pre1');
    expect(old.code).toMatch(/^KMT[2-9A-HJKMNP-TV-Z]{6}$/);
    await world.setFee(100_000);
    await world.setSetting(paymentSettings.paymentMemoPrefix.key, 'vttf');
    const fresh = await register('pre2');
    expect(fresh.code).toMatch(/^VTTF[2-9A-HJKMNP-TV-Z]{6}$/);

    const found = await searchCode(`MBVCB.9 ${fresh.code} chuyen khoan`).expect(200);
    expect(found.body.paymentCodePrefix).toBe('VTTF');
    expect(found.body.data.map((r: { payment: { code: string } }) => r.payment.code)).toEqual([fresh.code]);
    for (const typed of [old.code, old.code.toLowerCase(), old.code.slice(3)]) {
      const hit = await searchCode(typed).expect(200);
      expect(hit.body.data.map((r: { payment: { code: string } }) => r.payment.code), typed).toEqual(typed === old.code.slice(3) ? [] : [old.code]);
    }
    expect((await searchCode('KMT0000').expect(200)).body.total).toBe(0);

    const member = await kit.post(R.membershipPaymentCode(old.playerId), {}, old.visitor.cookie).expect(200);
    expect(member.body.data.code).toMatch(/^VTTFHV[2-9A-HJKMNP-TV-Z]{6}$/);
    const asList = await kit.admin.get(`${API}/memberships?q=${world.fx.tag}&filter[code]=${member.body.data.code}`, adminCookie).expect(200);
    expect(asList.body.data.map((r: { playerId: string }) => r.playerId)).toEqual([old.playerId]);
  });

  const coded = (playerId: string, year: number, code: string) =>
    kit.prisma.membership.create({ data: { playerId, year, amountVnd: 100_000, status: 'PENDING', paymentCode: code } });

  it('merge moves memberships, keeps the stronger row, and refuses two decided rows of one year', async () => {
    await world.setFee(100_000);
    const [target, source] = [await world.player('M1'), await world.player('M2')];
    await mark('paid', { playerId: source.id, year: YEAR }).expect(200);
    await mark('waive', { playerId: source.id, year: YEAR + 1, note: 'Đội tuyển' }).expect(200);
    await mark('paid', { playerId: target.id, year: YEAR + 1 }).expect(200);
    const blocked = await preview(target.id, source.id).expect(200);
    expect(blocked.body.data.canMerge).toBe(false);
    expect(blocked.body.data.conflicts).toEqual([{ code: 'MEMBERSHIP_CONFLICT', message: `Hai hồ sơ cùng có hội viên năm ${YEAR + 1}; bấm "Hoàn tác" ở một bên rồi gộp lại` }]);
    expect(blocked.body.data.membershipYears).toEqual([YEAR]);
    const refused = await merge(target.id, source.id).expect(409);
    expect(refused.body.error.issues[0].code).toBe('MEMBERSHIP_CONFLICT');
    expect(await rowsOf(source.id)).toEqual([[YEAR, 'PAID'], [YEAR + 1, 'WAIVED']]);

    await mark('undo', { playerId: source.id, year: YEAR + 1 }).expect(200); // PENDING without code: dropped by PAID
    await mark('paid', { playerId: source.id, year: YEAR + 2 }).expect(200); // decided beats target PENDING (no code)
    await mark('paid', { playerId: target.id, year: YEAR + 2 }).expect(200);
    await mark('undo', { playerId: target.id, year: YEAR + 2 }).expect(200);
    await mark('paid', { playerId: target.id, year: YEAR + 3 }).expect(200); // PENDING vs PENDING keeps the target's
    await kit.prisma.membership.create({ data: { playerId: source.id, year: YEAR + 4, amountVnd: 100_000, status: 'PENDING' } });
    await kit.prisma.membership.create({ data: { playerId: target.id, year: YEAR + 4, amountVnd: 100_000, status: 'PENDING' } });
    await merge(target.id, source.id).expect(200);
    expect(await rowsOf(target.id)).toEqual([[YEAR, 'PAID'], [YEAR + 1, 'PAID'], [YEAR + 2, 'PAID'], [YEAR + 3, 'PAID'], [YEAR + 4, 'PENDING']]);
    expect(await rowsOf(source.id)).toEqual([]);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { action: 'player.merge', entityId: target.id } });
    const { memberships } = audit.after as { memberships: { moved: { year: number; status: string }[]; dropped: { year: number; status: string; side: string; paymentCode: string | null; amountVnd: number }[] } };
    expect(memberships.moved.map((r) => [r.year, r.status])).toEqual([[YEAR, 'PAID'], [YEAR + 2, 'PAID']]);
    expect(memberships.dropped.map((r) => [r.year, r.side, r.status, r.amountVnd]).sort()).toEqual(
      [[YEAR + 1, 'source', 'PENDING', 100_000], [YEAR + 4, 'source', 'PENDING', 100_000], [YEAR + 2, 'target', 'PENDING', 100_000]].sort(),
    );
  });

  it('a merge that would drop a row holding an issued transfer code is refused, on either side, until it is resolved', async () => {
    const [target, source] = [await world.player('H1'), await world.player('H2')];
    await mark('paid', { playerId: target.id, year: YEAR }).expect(200);
    await coded(source.id, YEAR, 'KMTHV23456AA');
    const blocked = await merge(target.id, source.id).expect(409);
    expect(blocked.body.error.issues[0]).toMatchObject({ code: 'MEMBERSHIP_CONFLICT' });
    expect(blocked.body.error.issues[0].message).toContain(`năm ${YEAR}`);
    expect(blocked.body.error.issues[0].message).toContain('hồ sơ bị gộp');
    expect(blocked.body.error.issues[0].message).toContain('Hủy mã');
    expect(await rowsOf(source.id)).toEqual([[YEAR, 'PENDING']]);
    expect(await kit.prisma.membership.count({ where: { paymentCode: 'KMTHV23456AA' } })).toBe(1);

    const [target2, source2] = [await world.player('H3'), await world.player('H4')];
    await coded(target2.id, YEAR, 'KMTHV23456BB');
    await mark('paid', { playerId: source2.id, year: YEAR }).expect(200);
    const other = await preview(target2.id, source2.id).expect(200);
    expect(other.body.data.conflicts[0].message).toContain('hồ sơ được giữ');
    // Resolved: the payment is confirmed on the profile that holds the code, then the PENDING row without it is dropped.
    await mark('paid', { playerId: target2.id, year: YEAR }).expect(200);
    expect((await preview(target2.id, source2.id).expect(200)).body.data.conflicts[0].message).toContain('Hoàn tác');
  });

  it('"Hủy mã" resolves a coded unpaid source: cash-paid target merges, and both audits hold the code', async () => {
    const [target, source] = [await world.player('C1'), await world.player('C2')];
    await mark('paid', { playerId: target.id, year: YEAR }).expect(200);
    await coded(source.id, YEAR, 'KMTHV23456CC');
    await merge(target.id, source.id).expect(409);
    const cancelled = await mark('cancel-code', { playerId: source.id, year: YEAR }).expect(200);
    expect(cancelled.body.data.paymentCode).toBeNull();
    await mark('cancel-code', { playerId: source.id, year: YEAR }).expect(200); // idempotent: no second audit row
    expect(await kit.prisma.auditLog.count({ where: { action: 'membership.codeCancel', reason: { contains: 'KMTHV23456CC' } } })).toBe(1);
    await merge(target.id, source.id).expect(200);
    expect(await rowsOf(target.id)).toEqual([[YEAR, 'PAID']]);
    const merged = await kit.prisma.auditLog.findFirstOrThrow({ where: { action: 'player.merge', entityId: target.id } });
    const { memberships } = merged.after as { memberships: { dropped: { paymentCode: string | null }[] } };
    expect(memberships.dropped).toHaveLength(1);
    const cancel = await kit.prisma.auditLog.findFirstOrThrow({ where: { action: 'membership.codeCancel', reason: { contains: 'KMTHV23456CC' } } });
    expect((cancel.before as { paymentCode: string }).paymentCode).toBe('KMTHV23456CC');
    expect((cancel.before as { amountVnd: number }).amountVnd).toBeGreaterThan(-1);
  });

  it('cancelling a decided row is refused, and PENDING-without-code vs PENDING-with-code keeps the code', async () => {
    const target = await world.player('C3');
    await mark('paid', { playerId: target.id, year: YEAR }).expect(200);
    await mark('cancel-code', { playerId: target.id, year: YEAR }).expect(200); // PAID has no code: nothing to cancel
    await kit.prisma.membership.update({ where: { playerId_year: { playerId: target.id, year: YEAR } }, data: { paymentCode: 'KMTHV23456DD' } });
    await mark('cancel-code', { playerId: target.id, year: YEAR }).expect(409);
    await mark('undo', { playerId: target.id, year: YEAR }).expect(200);
    await mark('cancel-code', { playerId: target.id, year: YEAR }).expect(200);
    const [t2, s2] = [await world.player('C5'), await world.player('C6')];
    await kit.prisma.membership.create({ data: { playerId: t2.id, year: YEAR, amountVnd: 100_000, status: 'PENDING' } });
    await coded(s2.id, YEAR, 'KMTHV23456EE');
    expect((await preview(t2.id, s2.id).expect(200)).body.data.canMerge).toBe(true);
    await merge(t2.id, s2.id).expect(200);
    expect((await kit.prisma.membership.findUniqueOrThrow({ where: { playerId_year: { playerId: t2.id, year: YEAR } } })).paymentCode).toBe('KMTHV23456EE');
  });
});
