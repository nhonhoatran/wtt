import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_ACCOUNT_ROUTES } from '@kamito/shared';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { cleanupAccountLinks, createClaim, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';

const R = PUBLIC_ACCOUNT_ROUTES;

describe('typed doubles partner: flags, candidates, views of decided rows, races (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let admin: string;
  let fx: Fixtures;
  let ageSubEventId: string;
  let categoryId: string;
  const visitors: Visitor[] = [];

  const visitor = async (label: string) => {
    const v = await kit.visitor(label);
    visitors.push(v);
    return v;
  };
  const owned = async (v: Visitor, gender: 'MALE' | 'FEMALE', name: string, birthYear = 2000) => {
    const p = await createPlayer(kit.admin, admin, fx, { fullName: name, gender, birthYear });
    await createClaim(kit.prisma, { publicUserId: v.id, playerId: p.id, status: 'APPROVED' });
    return p;
  };
  const typed = (extra: object = {}) => ({ fullName: `Flag Partner ${fx.tag}`, gender: 'MALE', birthDate: '2011-03-09', consent: true, ...extra });
  const submit = (v: Visitor, subEventId: string, playerIds: string[], partner: object = typed()) =>
    kit.post(R.registrations, { subEventId, playerIds, partner, locale: 'vi' }, v.cookie);
  const proposal = async (label: string, partner: object = typed()) => {
    const v = await visitor(label);
    const own = await owned(v, 'MALE', `Own ${label} ${fx.tag}`);
    const res = await submit(v, fx.subEvents.MD!, [own.id], partner).expect(201);
    return { v, own, id: res.body.data.id as string };
  };
  const post = (id: string, action: string, body: object = {}) => kit.admin.write('post', `${API}/registrations/${id}/${action}`, admin, body);
  const adminRow = async (id: string) =>
    (await kit.admin.http.get(`${API}/registrations?filter[eventId]=${fx.eventId}`).set('Cookie', admin).expect(200)).body.data.find((r: { id: string }) => r.id === id);
  const mine = async (v: Visitor) => (await kit.get(R.registrations, v.cookie).expect(200)).body.data[0];

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    admin = await kit.adminCookie();
    fx = await createEventFixtures(kit.admin, admin);
    await openEventForRegistration(kit.prisma, fx.eventId);
    const md = await kit.prisma.discipline.findFirstOrThrow({ where: { code: 'MD' } });
    categoryId = (await kit.prisma.category.create({ data: { kind: 'OPEN', code: `PA${fx.tag}`, name: `PA ${fx.tag}`, maxAge: 18 } })).id;
    const res = await kit.admin.write('post', `${API}/events/${fx.eventId}/sub-events`, admin, { disciplineId: md.id, categoryId, format: 'KNOCKOUT' });
    expect(res.status).toBe(201);
    ageSubEventId = res.body.data.id;
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      const rows = await kit.prisma.registration.findMany({ where: { registrantId: { in: visitors.map((x) => x.id) } }, select: { id: true } });
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: rows.map((r) => r.id) } } });
      await cleanupAccountLinks(kit.prisma, { publicUserIds: visitors.map((x) => x.id) });
      fx.playerIds.push(...(await kit.prisma.player.findMany({ where: { fullName: { contains: fx.tag } }, select: { id: true } })).map((p) => p.id));
      await cleanupFixtures(kit.admin, fx);
      await kit.prisma.category.deleteMany({ where: { id: categoryId } });
    } finally {
      await kit.close();
    }
  }, 60_000);

  it('computes GENDER and AGE flags from the typed partner and stores them without a playerId', async () => {
    const v = await visitor('f1');
    const own = await owned(v, 'MALE', `Own f1 ${fx.tag}`, 2090);
    const res = await submit(v, ageSubEventId, [own.id], typed({ gender: 'FEMALE' })).expect(201);
    const flags = (await kit.prisma.registration.findUniqueOrThrow({ where: { id: res.body.data.id } })).flags as { code: string; playerId?: string }[];
    expect(flags.map((f) => f.code).sort()).toEqual(['AGE_ABOVE', 'GENDER', 'PROPOSED_PARTNER']);
    expect(flags.every((f) => f.playerId === undefined)).toBe(true);
    expect(res.body.data.needsReview).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/2011|tuổi/);
  });

  it('partner review leaves out the registrant own player and players of the other gender', async () => {
    const name = `Same Name ${fx.tag}`;
    const { id, own } = await proposal('c1', typed({ fullName: name }));
    await kit.prisma.player.update({ where: { id: own.id }, data: { fullName: name, normalizedName: name.toLowerCase() } });
    const female = await createPlayer(kit.admin, admin, fx, { fullName: name, gender: 'FEMALE', birthYear: 2011 });
    const third = await createPlayer(kit.admin, admin, fx, { fullName: name, gender: 'MALE', birthYear: 2011 });
    const res = await kit.admin.http.get(`${API}/registrations/${id}/partner-review`).set('Cookie', admin).expect(200);
    const ids = res.body.data.candidates.map((c: { id: string }) => c.id);
    expect(ids).toContain(third.id);
    expect(ids).not.toContain(own.id);
    expect(ids).not.toContain(female.id);
  });

  it('shows the typed partner only while PENDING, in both views', async () => {
    const live = await proposal('v0');
    expect((await mine(live.v)).proposedPartner).toEqual({ name: `Flag Partner ${fx.tag}`, club: null });
    expect((await adminRow(live.id)).proposedPartner).toMatchObject({ fullName: `Flag Partner ${fx.tag}`, birthYear: 2011 });
    const rejected = await proposal('v1');
    await post(rejected.id, 'reject').expect(200);
    expect((await mine(rejected.v)).proposedPartner).toBeNull();
    expect((await adminRow(rejected.id)).proposedPartner).toBeNull();
    const cancelled = await proposal('v2');
    await kit.post(R.cancel(cancelled.id), {}, cancelled.v.cookie).expect(200);
    expect((await mine(cancelled.v)).proposedPartner).toBeNull();
    expect((await adminRow(cancelled.id)).proposedPartner).toBeNull();
  });

  it('two admins deciding at once give one 200 and one 409', async () => {
    const { id } = await proposal('r1');
    const partner = await createPlayer(kit.admin, admin, fx, { fullName: `Race Partner ${fx.tag}`, gender: 'MALE' });
    const results = await Promise.all([post(id, 'approve', { partner: { playerId: partner.id } }), post(id, 'approve', { partner: { playerId: partner.id } })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await kit.prisma.entry.count({ where: { id: results.find((r) => r.status === 200)!.body.data.entryId } })).toBe(1);
  });

  it('approve against a visitor cancel: exactly one wins and the row ends consistent', async () => {
    const { id, v } = await proposal('r2');
    const partner = await createPlayer(kit.admin, admin, fx, { fullName: `Cancel Partner ${fx.tag}`, gender: 'MALE' });
    const [approve, cancel] = await Promise.all([post(id, 'approve', { partner: { playerId: partner.id } }), kit.post(R.cancel(id), {}, v.cookie)]);
    expect([approve.status, cancel.status].sort()).toEqual([200, 409]);
    const row = await kit.prisma.registration.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: approve.status === 200 ? 'APPROVED' : 'CANCELLED', partnerGender: null, partnerBirthDate: null });
    expect(row.entryId !== null).toBe(approve.status === 200);
  });

  it('answers 422, not 500, for a control character in the typed partner name', async () => {
    const v = await visitor('n1');
    const own = await owned(v, 'MALE', `Own n1 ${fx.tag}`);
    await submit(v, fx.subEvents.MD!, [own.id], typed({ fullName: 'A\u0000B' })).expect(422);
    await submit(v, fx.subEvents.MD!, [own.id], typed({ club: 'C\u202eD' })).expect(422);
  });
});
