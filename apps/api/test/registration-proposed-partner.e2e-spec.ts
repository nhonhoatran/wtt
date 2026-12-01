import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_ACCOUNT_ROUTES } from '@kamito/shared';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { cleanupAccountLinks, createClaim, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { configureBankAccount, setSubEventFee } from './support/registration-payment-fixtures.js';

const R = PUBLIC_ACCOUNT_ROUTES;
const BIRTH = '2011-03-09';

describe('registration with a typed doubles partner (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let admin: string;
  let fx: Fixtures;
  const visitors: Visitor[] = [];
  const regIds: string[] = [];

  const visitor = async (label: string) => {
    const v = await kit.visitor(label);
    visitors.push(v);
    return v;
  };
  const owned = async (v: Visitor, gender: 'MALE' | 'FEMALE', label: string) => {
    const p = await createPlayer(kit.admin, admin, fx, { fullName: `${label} ${fx.tag}`, gender });
    await createClaim(kit.prisma, { publicUserId: v.id, playerId: p.id, status: 'APPROVED' });
    return p;
  };
  const typed = (extra: object = {}) => ({ fullName: `Typed Partner ${fx.tag}`, gender: 'MALE', birthDate: BIRTH, club: 'CLB Moi', consent: true, ...extra });
  const submit = (v: Visitor, code: string, playerIds: string[], partner: object | undefined = typed()) =>
    kit.post(R.registrations, { subEventId: fx.subEvents[code], playerIds, partner, locale: 'vi' }, v.cookie);
  /** A PENDING registration with a typed partner; returns the visitor, own player and registration id. */
  const proposal = async (label: string, code = 'MD', gender: 'MALE' | 'FEMALE' = 'MALE', partner: object = typed({ gender })) => {
    const v = await visitor(label);
    const own = await owned(v, gender, `Own ${label}`);
    const res = await submit(v, code, [own.id], partner).expect(201);
    regIds.push(res.body.data.id);
    return { v, own, id: res.body.data.id as string };
  };
  const post = (id: string, action: string, body: object = {}) => kit.admin.write('post', `${API}/registrations/${id}/${action}`, admin, body);
  const row = (id: string) => kit.prisma.registration.findUniqueOrThrow({ where: { id } });
  const review = (id: string) => kit.admin.http.get(`${API}/registrations/${id}/partner-review`).set('Cookie', admin);

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    admin = await kit.adminCookie();
    fx = await createEventFixtures(kit.admin, admin);
    await openEventForRegistration(kit.prisma, fx.eventId);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    try {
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

  it('stores the typed partner, flags it for BTC and shows the registrant only name and club', async () => {
    const { id, own } = await proposal('s1');
    const stored = await row(id);
    expect(stored).toMatchObject({ playerAId: own.id, playerBId: null, partnerFullName: `Typed Partner ${fx.tag}`, partnerGender: 'MALE', partnerClub: 'CLB Moi' });
    expect(stored.partnerBirthDate?.toISOString().slice(0, 10)).toBe(BIRTH);
    expect(stored.flags).toEqual(expect.arrayContaining([{ code: 'PROPOSED_PARTNER' }]));
    const mine = (await kit.get(R.registrations, visitors[visitors.length - 1]!.cookie).expect(200)).body.data[0];
    expect(mine.proposedPartner).toEqual({ name: `Typed Partner ${fx.tag}`, club: 'CLB Moi' });
    expect(mine.players).toHaveLength(1);
    expect(JSON.stringify(mine)).not.toMatch(/2011|MALE|PROPOSED_PARTNER/);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: id, action: 'registration.create' } });
    expect(audit.after).toMatchObject({ proposedPartner: true });
    expect(JSON.stringify(audit)).not.toContain('Typed Partner');
    const listed = await kit.admin.http.get(`${API}/registrations?filter[eventId]=${fx.eventId}`).set('Cookie', admin).expect(200);
    expect(listed.body.data.find((r: { id: string }) => r.id === id).proposedPartner).toEqual({ fullName: `Typed Partner ${fx.tag}`, club: 'CLB Moi', birthYear: 2011 });
  });

  it('refuses a typed partner on singles, with two player ids, or without consent', async () => {
    const v = await visitor('s2');
    const own = await owned(v, 'MALE', 'Own s2');
    const other = await owned(v, 'MALE', 'Own s2b');
    const single = await submit(v, 'MS', [own.id]).expect(422);
    expect(single.body.error).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(JSON.stringify(single.body)).toContain('partner');
    await submit(v, 'MD', [own.id, other.id]).expect(422);
    await submit(v, 'MD', [own.id], typed({ consent: false })).expect(422);
    expect(await kit.prisma.registration.count({ where: { registrantId: v.id } })).toBe(0);
  });

  it('flags a same-gender typed partner in a mixed event for review', async () => {
    const { id, v } = await proposal('x1', 'XD', 'MALE');
    expect((await row(id)).flags).toEqual(expect.arrayContaining([{ code: 'MIXED_PAIR' }, { code: 'PROPOSED_PARTNER' }]));
    expect((await kit.get(R.registrations, v.cookie).expect(200)).body.data[0].needsReview).toBe(true);
  });

  it('lists same-gender name matches with the typed birth date, and 404s without a proposal', async () => {
    const { id } = await proposal('r1');
    const match = await createPlayer(kit.admin, admin, fx, { fullName: `Typed Partner ${fx.tag}`, gender: 'MALE', birthYear: 2011 });
    const res = await review(id).expect(200);
    expect(res.body.data).toMatchObject({ registrationId: id, proposed: { fullName: `Typed Partner ${fx.tag}`, gender: 'MALE', birthDate: BIRTH, club: 'CLB Moi' } });
    expect(res.body.data.candidates[0]).toMatchObject({ id: match.id, match: 'NAME' });
    const plain = await visitor('r2');
    const mine = await owned(plain, 'MALE', 'Own r2');
    const single = await kit.post(R.registrations, { subEventId: fx.subEvents.MS, playerIds: [mine.id], locale: 'vi' }, plain.cookie).expect(201);
    regIds.push(single.body.data.id);
    await review(single.body.data.id).expect(404);
  });

  it('demands a decision on approve, and refuses one without a proposal', async () => {
    const { id } = await proposal('d1');
    expect((await post(id, 'approve').expect(409)).body.error.code).toBe('PARTNER_DECISION_REQUIRED');
    const v = await visitor('d2');
    const mine = await owned(v, 'MALE', 'Own d2');
    const plain = await kit.post(R.registrations, { subEventId: fx.subEvents.MS, playerIds: [mine.id], locale: 'vi' }, v.cookie).expect(201);
    regIds.push(plain.body.data.id);
    expect((await post(plain.body.data.id, 'approve', { partner: { playerId: mine.id } }).expect(422)).body.error.code).toBe('PARTNER_NOT_PROPOSED');
  });

  it('links an existing profile: entry for the pair, ids sorted, gender and birth date erased', async () => {
    const { id, own } = await proposal('l1');
    const partner = await createPlayer(kit.admin, admin, fx, { fullName: `Linked Partner ${fx.tag}`, gender: 'MALE' });
    const res = await post(id, 'approve', { partner: { playerId: partner.id } }).expect(200);
    const stored = await row(id);
    expect(stored).toMatchObject({ status: 'APPROVED', entryId: res.body.data.entryId, partnerGender: null, partnerBirthDate: null });
    expect([stored.playerAId, stored.playerBId]).toEqual([own.id, partner.id].sort());
    const pair = await kit.prisma.entry.findUniqueOrThrow({ where: { id: res.body.data.entryId }, include: { competitor: { include: { pair: true } } } });
    expect([pair.competitor.pair?.playerAId, pair.competitor.pair?.playerBId].sort()).toEqual([own.id, partner.id].sort());
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: id, action: 'registration.approve' } });
    expect(audit.after).toMatchObject({ partner: 'LINKED', partnerPlayerId: partner.id });
  });

  it('creates a private noindex profile and audits player.create', async () => {
    const { id } = await proposal('c1');
    const res = await post(id, 'approve', { partner: { create: { fullName: `Created Partner ${fx.tag}`, gender: 'MALE', birthDate: BIRTH, club: 'CLB Moi' } } }).expect(200);
    const stored = await row(id);
    const created = await kit.prisma.player.findFirstOrThrow({ where: { fullName: `Created Partner ${fx.tag}` } });
    expect(created).toMatchObject({ isPublicProfile: false, noindex: true, club: 'CLB Moi' });
    expect([stored.playerAId, stored.playerBId]).toContain(created.id);
    expect(stored).toMatchObject({ status: 'APPROVED', partnerGender: null, partnerBirthDate: null, entryId: res.body.data.entryId });
    expect(await kit.prisma.auditLog.count({ where: { entityId: created.id, action: 'player.create' } })).toBe(1);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: id, action: 'registration.approve' } });
    expect(audit.after).toMatchObject({ partner: 'CREATED', partnerPlayerId: created.id });
  });

  it('erases gender and birth date on reject and on visitor cancel', async () => {
    const rejected = await proposal('e1');
    await post(rejected.id, 'reject').expect(200);
    expect(await row(rejected.id)).toMatchObject({ status: 'REJECTED', partnerFullName: `Typed Partner ${fx.tag}`, partnerGender: null, partnerBirthDate: null });
    const cancelled = await proposal('e2');
    await kit.post(R.cancel(cancelled.id), {}, cancelled.v.cookie).expect(200);
    expect(await row(cancelled.id)).toMatchObject({ status: 'CANCELLED', partnerGender: null, partnerBirthDate: null });
  });

  it('the CHECK refuses a decided row that keeps the partner gender or birth date', async () => {
    const { id } = await proposal('k1');
    await expect(kit.prisma.registration.update({ where: { id }, data: { status: 'REJECTED' } })).rejects.toThrow(/partner_shape_check/);
    await expect(kit.prisma.registration.update({ where: { id }, data: { partnerGender: null } })).rejects.toThrow(/partner_shape_check/);
  });

  it('a paid sub-event: the proposal pays once, confirm then approve with a decision', async () => {
    const restore = await configureBankAccount(kit.prisma);
    await setSubEventFee(kit.prisma, fx.subEvents.WD!, 100_000);
    try {
      const { id, v } = await proposal('p1', 'WD', 'FEMALE');
      const stored = await row(id);
      expect(stored).toMatchObject({ feeVnd: 100_000, paidAt: null, partnerGender: 'FEMALE' });
      expect(stored.paymentCode).toBeTruthy();
      expect((await kit.get(R.registrations, v.cookie).expect(200)).body.data[0].payment).toMatchObject({ state: 'AWAITING' });
      const partner = await createPlayer(kit.admin, admin, fx, { fullName: `Paid Partner ${fx.tag}`, gender: 'FEMALE' });
      expect((await post(id, 'approve', { partner: { playerId: partner.id } }).expect(409)).body.error.code).toBe('PAYMENT_NOT_CONFIRMED');
      await post(id, 'payment/confirm').expect(200);
      await post(id, 'approve', { partner: { playerId: partner.id } }).expect(200);
      expect(await row(id)).toMatchObject({ status: 'APPROVED', partnerGender: null, partnerBirthDate: null });
    } finally {
      await setSubEventFee(kit.prisma, fx.subEvents.WD!, 0);
      await restore();
    }
  });
});
