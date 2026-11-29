import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_ACCOUNT_ROUTES } from '@kamito/shared';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { cleanupAccountLinks, createClaim, createRegistration, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';

const R = PUBLIC_ACCOUNT_ROUTES;

describe('public account registrations (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let adminCookie: string;
  let fx: Fixtures;
  let slug: string;
  let ageSubEventId: string;
  let capSubEventId: string;
  const categoryIds: string[] = [];
  const visitors: Visitor[] = [];

  const v = async (label: string) => {
    const visitor = await kit.visitor(label);
    visitors.push(visitor);
    return visitor;
  };
  const player = async (gender: 'MALE' | 'FEMALE', label: string, extra: { birthYear?: number; publicDisplayName?: string } = {}) => {
    const { publicDisplayName, ...body } = extra;
    const created = await createPlayer(kit.admin, adminCookie, fx, { fullName: `${label} ${fx.tag}`, gender, ...body });
    await kit.prisma.player.update({ where: { id: created.id }, data: { isPublicProfile: true, publicDisplayName } });
    return created;
  };
  const owned = async (visitor: Visitor, gender: 'MALE' | 'FEMALE', label: string, extra = {}) => {
    const created = await player(gender, label, extra);
    await createClaim(kit.prisma, { publicUserId: visitor.id, playerId: created.id, status: 'APPROVED' });
    return created;
  };
  const register = (visitor: Visitor, code: string | { id: string }, playerIds: string[]) =>
    kit.post(R.registrations, { subEventId: typeof code === 'string' ? fx.subEvents[code] : code.id, playerIds, locale: 'vi' }, visitor.cookie);
  const counts = async () => ({
    entries: await kit.prisma.entry.count({ where: { subEvent: { eventId: fx.eventId } } }),
    competitors: await kit.prisma.competitor.count({ where: { playerId: { in: fx.playerIds } } }),
    pairs: await kit.prisma.pair.count({ where: { playerAId: { in: fx.playerIds } } }),
  });
  const setEvent = (data: object) => kit.prisma.event.update({ where: { id: fx.eventId }, data });

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    adminCookie = await kit.adminCookie();
    fx = await createEventFixtures(kit.admin, adminCookie);
    slug = (await kit.prisma.event.findUniqueOrThrow({ where: { id: fx.eventId }, select: { slug: true } })).slug;
    await openEventForRegistration(kit.prisma, fx.eventId);
    const ms = await kit.prisma.discipline.findFirstOrThrow({ where: { code: 'MS' } });
    const mk = async (code: string, data: object, body: object) => {
      const category = await kit.prisma.category.create({ data: { kind: 'OPEN', code: `${code}${fx.tag}`, name: `${code} ${fx.tag}`, ...data } });
      categoryIds.push(category.id);
      const res = await kit.admin.write('post', `${API}/events/${fx.eventId}/sub-events`, adminCookie, { disciplineId: ms.id, categoryId: category.id, format: 'KNOCKOUT', ...body });
      expect(res.status).toBe(201);
      return res.body.data.id as string;
    };
    ageSubEventId = await mk('AG', { maxAge: 18 }, {});
    capSubEventId = await mk('CP', {}, { maxEntries: 1 });
  }, 120_000);

  afterAll(async () => {
    try {
      const regs = await kit.prisma.registration.findMany({ where: { registrantId: { in: visitors.map((x) => x.id) } }, select: { id: true } });
      await cleanupAccountLinks(kit.prisma, { publicUserIds: visitors.map((x) => x.id) });
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: regs.map((r) => r.id) } } });
      await cleanupFixtures(kit.admin, fx);
      await kit.prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
    } finally {
      await kit.close();
    }
  }, 60_000);

  it('rejects anonymous callers and wrong secrets', async () => {
    await kit.get(R.registrations).expect(401);
    const user = await v('auth');
    await kit.get(R.registrations, user.cookie, { secret: null }).expect(403);
  });

  it('submits singles as PENDING without creating Entry, Competitor or Pair', async () => {
    const me = await v('s1');
    const mine = await owned(me, 'MALE', 'Don');
    const before = await counts();
    const res = await register(me, 'MS', [mine.id]).expect(201);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.body.data).toMatchObject({ status: 'PENDING', needsReview: false, byMe: true, canCancel: true, entryWithdrawn: false, decidedAt: null });
    expect(res.body.data.players).toEqual([{ id: mine.id, name: mine.fullName, club: null }]);
    expect(res.body.data.event.slug).toBe(slug);
    expect(await counts()).toEqual(before);
    const audit = await kit.prisma.auditLog.findMany({ where: { entityId: res.body.data.id, action: 'registration.create' } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actorType: 'PUBLIC_USER', actorId: me.id });
  });

  it('refuses a caller who owns none of the players, and validates the body', async () => {
    const me = await v('s2');
    const a = await player('MALE', 'Khac1');
    const b = await player('MALE', 'Khac2');
    const res = await register(me, 'MD', [a.id, b.id]).expect(403);
    expect(res.body.error.code).toBe('PLAYER_NOT_OWNED');
    const own = await owned(me, 'MALE', 'Own2');
    const three = await register(me, 'MD', [own.id, a.id, b.id]).expect(422);
    expect(three.body.error.code).toBe('VALIDATION_FAILED');
    const unknown = await register(me, 'MS', ['00000000-0000-4000-8000-000000000000']).expect(404);
    expect(unknown.body.error.code).toBe('PLAYER_NOT_FOUND');
    const noSub = await kit.post(R.registrations, { subEventId: '00000000-0000-4000-8000-000000000000', playerIds: [own.id], locale: 'vi' }, me.cookie).expect(404);
    expect(noSub.body.error.code).toBe('SUB_EVENT_NOT_FOUND');
  });

  it('accepts doubles with an unclaimed partner and lists byMe for both owners', async () => {
    const me = await v('d1');
    const partnerOwner = await v('d2');
    const mine = await owned(me, 'MALE', 'DoiA');
    const partner = await owned(partnerOwner, 'MALE', 'DoiB');
    const open = await player('MALE', 'DoiC');
    const unclaimed = await register(me, 'MD', [mine.id, open.id]).expect(201);
    expect(unclaimed.body.data.needsReview).toBe(false);
    const res = await register(me, 'MD', [partner.id, mine.id]).expect(409);
    expect(res.body.error.code).toBe('REGISTRATION_EXISTS');
    await kit.prisma.registration.deleteMany({ where: { id: unclaimed.body.data.id } });
    const created = await register(me, 'MD', [partner.id, mine.id]).expect(201);

    const mineList = await kit.get(R.registrations, me.cookie).expect(200);
    expect(mineList.body.data).toEqual([expect.objectContaining({ id: created.body.data.id, byMe: true, canCancel: true })]);
    const theirs = await kit.get(R.registrations, partnerOwner.cookie).expect(200);
    expect(theirs.body.data).toEqual([expect.objectContaining({ id: created.body.data.id, byMe: false, canCancel: true })]);
    expect(JSON.stringify(theirs.body)).not.toContain(me.email);
    const stranger = await v('d3');
    expect((await kit.get(R.registrations, stranger.cookie).expect(200)).body.data).toEqual([]);

    await kit.post(R.cancel(created.body.data.id), {}, stranger.cookie).expect(404);
    const cancelled = await kit.post(R.cancel(created.body.data.id), {}, partnerOwner.cookie).expect(200);
    expect(cancelled.body.data).toMatchObject({ status: 'CANCELLED', canCancel: false });
    expect(cancelled.body.data.decidedAt).toEqual(expect.any(String));
    const again = await kit.post(R.cancel(created.body.data.id), {}, me.cookie).expect(409);
    expect(again.body.error.code).toBe('REGISTRATION_NOT_PENDING');
    expect(await kit.prisma.auditLog.count({ where: { entityId: created.body.data.id, action: 'registration.cancel' } })).toBe(1);
  });

  it('lets the registrant cancel, and a cancelled request frees the players', async () => {
    const me = await v('c1');
    const mine = await owned(me, 'MALE', 'Huy');
    const first = await register(me, 'MS', [mine.id]).expect(201);
    await kit.post(R.cancel(first.body.data.id), {}, me.cookie).expect(200);
    await register(me, 'MS', [mine.id]).expect(201);
    await kit.post(R.cancel('not-a-uuid'), {}, me.cookie).expect(400);
  });

  it('flags gender, age and capacity for review without leaking eligibility text', async () => {
    const me = await v('f1');
    const mine = await owned(me, 'MALE', 'CoA');
    const partner = await player('FEMALE', 'Partner Legal Name', { publicDisplayName: `Alias ${fx.tag}` });
    const gender = await register(me, 'MD', [mine.id, partner.id]).expect(201);
    // The only issue concerns the named partner, so it must not surface to the registrant (partner-eligibility side channel).
    expect(gender.body.data.needsReview).toBe(false);
    const row = await kit.prisma.registration.findUniqueOrThrow({ where: { id: gender.body.data.id } });
    expect(row.flags).toEqual([{ code: 'GENDER', playerId: expect.any(String) }]);
    const text = JSON.stringify(gender.body);
    expect(text).not.toMatch(/tuổi|sinh|Partner Legal Name/);
    expect(text).toContain(`Alias ${fx.tag}`);

    const old = await owned(await v('f2'), 'MALE', 'Gia', { birthYear: 1990 });
    const oldOwner = visitors[visitors.length - 1]!;
    const aged = await register(oldOwner, { id: ageSubEventId }, [old.id]);
    expect(aged.status, JSON.stringify(aged.body)).toBe(201);
    expect(aged.body.data.needsReview).toBe(true);
    expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: aged.body.data.id } })).flags).toEqual([{ code: 'AGE_ABOVE', playerId: old.id }]);

    const taken = await player('MALE', 'Giu Cho');
    await kit.admin.write('post', `${API}/sub-events/${capSubEventId}/entries`, adminCookie, { playerIds: [taken.id] }).expect(201);
    const capOwner = await v('f3');
    const next = await owned(capOwner, 'MALE', 'Het Cho');
    await register(capOwner, { id: capSubEventId }, [next.id]).expect(201);
    const capRow = await kit.prisma.registration.findFirstOrThrow({ where: { registrantId: capOwner.id } });
    expect(capRow.flags).toEqual([{ code: 'CAPACITY' }]);
  });

  it('shows needsReview only for own-player or player-independent flags; admins keep every flag', async () => {
    const md = await kit.prisma.discipline.findFirstOrThrow({ where: { code: 'MD' } });
    const category = await kit.prisma.category.create({ data: { kind: 'OPEN', code: `AD${fx.tag}`, name: `AD ${fx.tag}`, maxAge: 18 } });
    categoryIds.push(category.id);
    const created = await kit.admin.write('post', `${API}/events/${fx.eventId}/sub-events`, adminCookie, { disciplineId: md.id, categoryId: category.id, format: 'KNOCKOUT' });
    expect(created.status).toBe(201);
    const subEventId = created.body.data.id as string;

    const me = await v('n1');
    const eventYear = (await kit.prisma.event.findUniqueOrThrow({ where: { id: fx.eventId }, select: { startDate: true } })).startDate.getUTCFullYear();
    const young = await owned(me, 'MALE', 'Tre', { birthYear: eventYear - 15 });
    const oldPartner = await player('MALE', 'Doi Gia', { birthYear: 1985 });
    const res = await register(me, { id: subEventId }, [young.id, oldPartner.id]);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.needsReview).toBe(false);
    expect((await kit.get(R.registrations, me.cookie).expect(200)).body.data[0].needsReview).toBe(false);
    const listed = await kit.admin.http.get(`${API}/registrations?filter[subEventId]=${subEventId}`).set('Cookie', adminCookie).expect(200);
    expect(listed.body.data[0].flags).toEqual([{ code: 'AGE_ABOVE', playerId: oldPartner.id }]);
  });

  it('accepts a pending request by another registrant for the same player and flags it for admins only', async () => {
    const first = await v('m1');
    const second = await v('m2');
    const shared = await player('MALE', 'Chung');
    const a = await owned(first, 'MALE', 'ChuA');
    const b = await owned(second, 'MALE', 'ChuB');
    const one = await register(first, 'MD', [a.id, shared.id]).expect(201);
    const two = await register(second, 'MD', [b.id, shared.id]).expect(201);
    expect(two.body.data.needsReview).toBe(false);
    expect(JSON.stringify(two.body)).not.toContain('DUPLICATE');
    const rows = await kit.prisma.registration.findMany({ where: { id: { in: [one.body.data.id, two.body.data.id] } }, orderBy: { createdAt: 'asc' } });
    expect(rows.map((row) => row.flags)).toEqual([[], [{ code: 'DUPLICATE_PENDING' }]]);
    await register(second, 'MD', [b.id, shared.id]).expect(409);
  });

  it('answers non-overridable and duplicate problems with codes only', async () => {
    const me = await v('e1');
    const mine = await owned(me, 'MALE', 'Trung');
    const same = await register(me, 'MD', [mine.id, mine.id]).expect(422);
    expect(same.body.error).toMatchObject({ code: 'ENTRY_INELIGIBLE', issues: [{ code: 'SAME_PLAYER' }] });

    const entered = await owned(await v('e2'), 'MALE', 'DaDangKy');
    await kit.admin.write('post', `${API}/sub-events/${fx.subEvents.MS}/entries`, adminCookie, { playerIds: [entered.id] }).expect(201);
    const res = await register(visitors[visitors.length - 1]!, 'MS', [entered.id]).expect(409);
    expect(res.body.error).toEqual({ code: 'ALREADY_ENTERED', message: 'Already entered' });
    expect(JSON.stringify(res.body)).not.toContain(entered.fullName);
  });

  it('caps pending requests at 20 per visitor', async () => {
    const me = await v('l1');
    const mine = await owned(me, 'MALE', 'Gioi Han');
    for (let i = 0; i < 20; i++) {
      const other = await player('MALE', `Cho ${i}`);
      await createRegistration(kit.prisma, { registrantId: me.id, subEventId: fx.subEvents.WS!, playerIds: [other.id] });
    }
    const res = await register(me, 'MS', [mine.id]).expect(409);
    expect(res.body.error.code).toBe('REGISTRATION_LIMIT');
  }, 120_000);

  it('closes by window state, publication, cancellation and published draw; a draft draw stays open', async () => {
    const me = await v('w1');
    const own = await owned(me, 'MALE', 'Cua So');
    const now = Date.now();
    try {
      for (const data of [
        { registrationOpensAt: null, registrationClosesAt: null },
        { registrationOpensAt: new Date(now + 3_600_000), registrationClosesAt: new Date(now + 7_200_000) },
        { registrationOpensAt: new Date(now - 7_200_000), registrationClosesAt: new Date(now - 3_600_000) },
        { publishStatus: 'DRAFT' as const },
        { isCancelled: true },
      ]) {
        await setEvent(data);
        const res = await register(me, 'MS', [own.id]).expect(409);
        expect(res.body.error.code).toBe('REGISTRATION_CLOSED');
        await openEventForRegistration(kit.prisma, fx.eventId);
        await setEvent({ isCancelled: false });
      }
      await kit.prisma.draw.create({ data: { subEventId: fx.subEvents.MS!, kind: 'MAIN', status: 'DRAFT', randomSeed: 'seed' } });
      await register(me, 'MS', [own.id]).expect(201);
      await kit.prisma.draw.update({ where: { subEventId_kind: { subEventId: fx.subEvents.MS!, kind: 'MAIN' } }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
      const other = await owned(await v('w2'), 'MALE', 'Da Boc');
      const res = await register(visitors[visitors.length - 1]!, 'MS', [other.id]).expect(409);
      expect(res.body.error.code).toBe('REGISTRATION_CLOSED');
    } finally {
      await openEventForRegistration(kit.prisma, fx.eventId);
      await setEvent({ isCancelled: false });
    }
  });

  it('serves the context with open flags and only approved owned players', async () => {
    const me = await v('x1');
    const approved = await owned(me, 'MALE', 'Da Duyet');
    const pending = await player('MALE', 'Dang Cho');
    await createClaim(kit.prisma, { publicUserId: me.id, playerId: pending.id });
    const rejected = await player('MALE', 'Bi Tu Choi');
    await createClaim(kit.prisma, { publicUserId: me.id, playerId: rejected.id, status: 'REJECTED' });
    const profile = await createPlayer(kit.admin, adminCookie, fx, { fullName: `Ho So Moi ${fx.tag}`, gender: 'MALE' });
    await kit.prisma.player.update({ where: { id: profile.id }, data: { isPublicProfile: false } });
    await kit.prisma.playerClaim.create({ data: { publicUserId: me.id, kind: 'NEW_PROFILE', status: 'APPROVED', playerId: profile.id, locale: 'vi', proposedFullName: profile.fullName } });

    const res = await kit.get(R.registrationContext(slug), me.cookie).expect(200);
    const ctx = res.body.data;
    expect(ctx).toMatchObject({ windowState: 'OPEN', event: { slug, timezone: expect.any(String), registration: { opensAt: expect.any(String), closesAt: expect.any(String) } } });
    expect(ctx.myPlayers.map((p: { id: string }) => p.id).sort()).toEqual([approved.id, profile.id].sort());
    const byCode = Object.fromEntries(ctx.subEvents.map((s: { code: string; open: boolean }) => [s.code, s.open]));
    expect(byCode.MD).toBe(true);
    expect(byCode.MS).toBe(false); // published draw from the window test
    await kit.get(R.registrationContext('khong-ton-tai'), me.cookie).expect(404);
    await setEvent({ publishStatus: 'DRAFT' });
    try {
      await kit.get(R.registrationContext(slug), me.cookie).expect(404);
    } finally {
      await setEvent({ publishStatus: 'PUBLISHED' });
    }
  });

  it('lets an owner register a private own player; others naming it get PLAYER_NOT_FOUND', async () => {
    const me = await v('p1');
    const rival = await v('p2');
    const mine = await owned(me, 'FEMALE', 'Rieng Tu');
    await kit.prisma.player.update({ where: { id: mine.id }, data: { isPublicProfile: false } });
    const rivalOwn = await owned(rival, 'MALE', 'Doi Thu');
    const ok = await register(me, 'WS', [mine.id]).expect(201);
    expect(ok.body.data.players[0].id).toBe(mine.id);
    const res = await register(rival, 'XD', [rivalOwn.id, mine.id]).expect(404);
    expect(res.body.error.code).toBe('PLAYER_NOT_FOUND');
  });
});
