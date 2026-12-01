import { PUBLIC_ACCOUNT_ROUTES, PUBLIC_SESSION_COOKIE, SSR_SECRET_HEADER } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { cleanupAccountLinks, createClaim, createNewProfileClaim, createRegistration, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PUBLIC, publicGet } from './support/public-api-kit.js';
import { PUBLIC_ACCOUNT_BASE, PublicAccountKit, type Visitor } from './support/public-account-kit.js';

const R = PUBLIC_ACCOUNT_ROUTES;
const valueOf = (cookie: string) => cookie.slice(cookie.indexOf('=') + 1);
const ZERO = '00000000-0000-4000-8000-000000000000';

describe('public account: session isolation, cross-visitor privacy and default-deny (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let adminCookie: string;
  let fx: Fixtures;
  let slug: string;
  let a: Visitor;
  let b: Visitor;
  let proposedName: string;
  let ownedPlayerId: string;
  let registrationId: string;
  let claimId: string;
  const visitors: Visitor[] = [];
  const secret = () => process.env.SSR_INTERNAL_SECRET!;
  const receiptPut = (cookie?: string) => {
    const req = kit.admin.http.put(`${PUBLIC_ACCOUNT_BASE}/${R.receipt(registrationId)}`).set(SSR_SECRET_HEADER, secret()).set('Content-Type', 'image/png');
    return (cookie ? req.set('Cookie', cookie) : req).send(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  };

  /** The ten visitor handlers, each with a body valid enough that validation cannot mask a missing auth check. */
  const calls = (cookie?: string) => [
    () => kit.get(`${R.lookup}?q=abcdef&purpose=claim`, cookie),
    () => kit.get(R.claims, cookie),
    () => kit.post(R.claims, { playerId: ownedPlayerId, locale: 'vi' }, cookie),
    () => kit.post(R.newProfile, { fullName: 'Probe Person', gender: 'MALE', birthDate: '2010-05-04', locale: 'vi' }, cookie),
    () => kit.get(R.registrations, cookie),
    () => kit.post(R.registrations, { subEventId: fx.subEvents.MS, playerIds: [ownedPlayerId], locale: 'vi' }, cookie),
    () => kit.get(R.registrationContext(slug), cookie),
    () => kit.post(R.cancel(registrationId), {}, cookie),
    () => kit.get(R.matches, cookie),
    () => receiptPut(cookie),
  ];

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    adminCookie = await kit.adminCookie();
    fx = await createEventFixtures(kit.admin, adminCookie, ['MS']);
    await openEventForRegistration(kit.prisma, fx.eventId);
    slug = (await kit.prisma.event.findUniqueOrThrow({ where: { id: fx.eventId }, select: { slug: true } })).slug;
    [a, b] = [await kit.visitor('iso-a'), await kit.visitor('iso-b')];
    visitors.push(a, b);
    const player = await createPlayer(kit.admin, adminCookie, fx, { fullName: `Isolation ${fx.tag}`, gender: 'MALE' });
    ownedPlayerId = player.id;
    claimId = (await createClaim(kit.prisma, { publicUserId: a.id, playerId: player.id, status: 'APPROVED' })).id;
    proposedName = `Zyxwvu Qponml ${fx.tag}`;
    await createNewProfileClaim(kit.prisma, { publicUserId: a.id, fullName: proposedName, birthDate: new Date('2010-05-04T00:00:00.000Z') });
    registrationId = (await createRegistration(kit.prisma, { registrantId: a.id, subEventId: fx.subEvents.MS!, playerIds: [player.id] })).id;
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      await cleanupAccountLinks(kit.prisma, { publicUserIds: visitors.map((v) => v.id) });
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: [registrationId, claimId] } } });
      await cleanupFixtures(kit.admin, fx);
    } finally {
      await kit.close();
    }
  }, 60_000);

  it('answers 401 without a cookie and 403 without the SSR secret on all ten visitor routes', async () => {
    expect(calls()).toHaveLength(10);
    const anonymous = await Promise.all(calls().map((call) => call()));
    expect(anonymous.map((res) => res.status)).toEqual(Array(10).fill(401));
    const noSecret = await Promise.all(calls(a.cookie).map((call) => call().set(SSR_SECRET_HEADER, 'wrong-secret')));
    expect(noSecret.map((res) => res.status)).toEqual(Array(10).fill(403));
  });

  it('never accepts an admin session on visitor routes, as-is or renamed to the public cookie', async () => {
    const renamed = `${PUBLIC_SESSION_COOKIE}=${valueOf(adminCookie)}`;
    for (const cookie of [adminCookie, renamed]) {
      const results = await Promise.all(calls(cookie).map((call) => call()));
      expect(results.map((res) => res.status)).toEqual(Array(10).fill(401));
    }
    expect(await kit.prisma.registration.count({ where: { registrantId: a.id } })).toBe(1);
  });

  it('never accepts a public session on the admin claim routes, as-is or renamed to the admin cookie', async () => {
    const adminName = adminCookie.split('=')[0]!;
    for (const cookie of [a.cookie, `${adminName}=${valueOf(a.cookie)}`]) {
      await kit.admin.get('/api/v1/admin/player-claims', cookie).expect(401);
      await kit.admin.get(`/api/v1/admin/player-claims/${claimId}/review`, cookie).expect(401);
      await kit.admin.get('/api/v1/admin/registrations', cookie).expect(401);
      await kit.admin.write('post', `/api/v1/admin/registrations/${registrationId}/approve`, cookie, {}).expect(401);
    }
    expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: registrationId } })).status).toBe('PENDING');
  });

  it('refuses a visitor whose email is no longer verified', async () => {
    const unverified = await kit.visitor('iso-unv');
    visitors.push(unverified);
    await kit.get(R.claims, unverified.cookie).expect(200);
    await kit.prisma.publicUser.update({ where: { id: unverified.id }, data: { emailVerified: false } });
    const results = await Promise.all(calls(unverified.cookie).map((call) => call()));
    expect(results.map((res) => res.status)).toEqual(Array(10).fill(401));
  });

  it('hides visitor A claims and registrations from visitor B (404 on cancel, empty lists)', async () => {
    expect((await kit.get(R.claims, b.cookie).expect(200)).body.data).toEqual([]);
    expect((await kit.get(R.registrations, b.cookie).expect(200)).body.data).toEqual([]);
    const cancel = await kit.post(R.cancel(registrationId), {}, b.cookie).expect(404);
    expect(cancel.body.error.code).toBe('REGISTRATION_NOT_FOUND');
    expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: registrationId } })).status).toBe('PENDING');
    const context = await kit.get(R.registrationContext(slug), b.cookie).expect(200);
    expect(context.body.data.myPlayers).toEqual([]);

    const mine = await kit.get(R.claims, a.cookie).expect(200);
    expect(JSON.stringify(mine.body)).toContain(proposedName);
    const bText = JSON.stringify([(await kit.get(R.claims, b.cookie)).body, (await kit.get(R.registrations, b.cookie)).body, context.body]);
    expect(bText).not.toContain(proposedName);
    expect(bText).not.toContain('2010-05-04');
  });

  it('lets no public endpoint return a proposed new-profile name or a birth date', async () => {
    const lookup = await kit.get(`${R.lookup}?q=${encodeURIComponent(proposedName)}&purpose=claim`, b.cookie).expect(200);
    expect(lookup.body.data).toEqual([]);
    const surfaces = [JSON.stringify(lookup.body)];
    for (const path of ['players', 'players?q=Zyxwvu', `players/${ownedPlayerId}`, 'events', `events/${slug}`, `events/${slug}/info`, 'site']) {
      const res = await publicGet(kit.admin, secret(), path);
      expect([200, 404], `${PUBLIC}/${path}`).toContain(res.status);
      surfaces.push(JSON.stringify(res.body));
    }
    for (const text of surfaces) {
      expect(text).not.toContain('Zyxwvu');
      expect(text).not.toContain('birthDate');
      expect(text).not.toContain('2010-05-04');
    }
  });

  it('answers 404 for every public/account path outside the ten routes, with the SSR secret and a valid cookie', async () => {
    const probes: [string, string][] = [
      ['get', 'me'], ['get', 'players'], ['get', 'players/lookup/x'], ['get', `claims/${ZERO}`], ['get', 'claims/new-profile'],
      ['get', `registrations/${ZERO}`], ['get', `registrations/${ZERO}/cancel`], ['post', `registrations/${ZERO}/approve`],
      ['post', `claims/${ZERO}/approve`], ['post', 'sign-in'], ['delete', R.claims], ['delete', `registrations/${ZERO}`],
      ['patch', R.registrations], ['patch', R.matches], ['post', R.matches], ['put', R.claims], ['get', `events/${slug}`], ['post', `events/${slug}/registration`],
    ];
    for (const [method, path] of probes) {
      const res = await kit.admin.http[method as 'get'](`${PUBLIC_ACCOUNT_BASE}/${path}`).set(SSR_SECRET_HEADER, secret()).set('Cookie', a.cookie).send(method === 'get' ? undefined : {});
      expect({ method, path, status: res.status }).toEqual({ method, path, status: 404 });
    }
  });
});
