import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_MAIL_QUEUE } from '@kamito/shared';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { cleanupAccountLinks, createClaim, createRegistration, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { openRevalidateQueue, removeOwn, tagsSince } from './support/revalidate-queue-probe.js';

describe('admin registration approval (real Postgres)', () => {
  let kit: PublicAccountKit;
  let adminCookie: string;
  let operatorCookie: string;
  let fx: Fixtures;
  let slug: string;
  const visitorIds: string[] = [];
  const categoryIds: string[] = [];
  const startedAt = Date.now();
  const revalidate = openRevalidateQueue();
  const mailQueue = new Queue(PUBLIC_MAIL_QUEUE, { connection: { url: process.env.REDIS_URL }, prefix: process.env.QUEUE_PREFIX });

  const prisma = () => kit.prisma;
  const man = (label: string) => createPlayer(kit.admin, adminCookie, fx, { fullName: `Nam ${label} ${fx.tag}`, gender: 'MALE' });
  const woman = (label: string) => createPlayer(kit.admin, adminCookie, fx, { fullName: `Nữ ${label} ${fx.tag}`, gender: 'FEMALE' });
  const approve = (id: string, body: object = {}, cookie = adminCookie) => kit.admin.write('post', `${API}/registrations/${id}/approve`, cookie, body);
  const reject = (id: string, body: object = {}, cookie = adminCookie) => kit.admin.write('post', `${API}/registrations/${id}/reject`, cookie, body);
  const getAs = (path: string, cookie = adminCookie) => kit.admin.http.get(`${API}/${path}`).set('Cookie', cookie);

  /** A verified visitor who owns (APPROVED claim) every given player. */
  async function owner(...players: { id: string }[]): Promise<Visitor> {
    const visitor = await kit.visitor('owner');
    visitorIds.push(visitor.id);
    for (const player of players) await createClaim(prisma(), { publicUserId: visitor.id, playerId: player.id, status: 'APPROVED' });
    return visitor;
  }
  const pending = (visitor: Visitor, subEventId: string, players: { id: string }[], flags: object[] = []) =>
    createRegistration(prisma(), { registrantId: visitor.id, subEventId, playerIds: players.map((p) => p.id) as [string], flags: flags as never });

  /** Extra singles/doubles sub-event of the event with its own category (optionally capped). */
  async function subEventOf(code: 'MS' | 'MD', maxEntries?: number): Promise<string> {
    const category = await prisma().category.create({ data: { kind: 'OPEN', code: `R${randomUUID().slice(0, 6)}`, name: `Reg ${fx.tag}` } });
    categoryIds.push(category.id);
    const discipline = await prisma().discipline.findFirstOrThrow({ where: { code } });
    const res = await kit.admin
      .write('post', `${API}/events/${fx.eventId}/sub-events`, adminCookie, { disciplineId: discipline.id, categoryId: category.id, format: 'KNOCKOUT', ...(maxEntries && { maxEntries }) })
      .expect(201);
    return res.body.data.id as string;
  }
  const audits = (entityId: string, action: string) => prisma().auditLog.findMany({ where: { entityId, action } });

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    adminCookie = await kit.adminCookie();
    operatorCookie = await kit.operatorCookie();
    fx = await createEventFixtures(kit.admin, adminCookie);
    await openEventForRegistration(prisma(), fx.eventId);
    slug = (await prisma().event.findUniqueOrThrow({ where: { id: fx.eventId }, select: { slug: true } })).slug;
  });

  afterAll(async () => {
    if (kit) {
      const ids = (await prisma().registration.findMany({ where: { registrantId: { in: visitorIds } }, select: { id: true } })).map((row) => row.id);
      await removeOwn(revalidate, startedAt, slug).catch(() => undefined);
      await Promise.all(ids.map((id) => mailQueue.remove(`pnotice-registration-${id}`).catch(() => undefined)));
      await cleanupAccountLinks(prisma(), { publicUserIds: visitorIds });
      await prisma().auditLog.deleteMany({ where: { entityId: { in: ids } } });
      await cleanupFixtures(kit.admin, fx);
      await prisma().category.deleteMany({ where: { id: { in: categoryIds } } });
      await kit.close();
    }
    await revalidate.close();
    await mailQueue.close();
  });

  it('refuses RESULTS_OPERATOR on all four routes', async () => {
    const id = randomUUID();
    await getAs('registrations', operatorCookie).expect(403);
    await getAs(`events/${fx.eventId}/registration-counts`, operatorCookie).expect(403);
    await approve(id, {}, operatorCookie).expect(403);
    await reject(id, {}, operatorCookie).expect(403);
  });

  it('approves a singles registration into a CONFIRMED MAIN/DIRECT entry with shared audit request id and tags', async () => {
    const player = await man('Đơn');
    const visitor = await owner(player);
    const row = await pending(visitor, fx.subEvents.MS!, [player]);
    const res = await approve(row.id, { note: 'Chào mừng' }).expect(200);
    expect(res.body.data).toMatchObject({ id: row.id, status: 'APPROVED' });
    const entry = await prisma().entry.findUniqueOrThrow({ where: { id: res.body.data.entryId } });
    expect(entry).toMatchObject({ status: 'CONFIRMED', stage: 'MAIN', quotaType: 'DIRECT', seed: null, subEventId: fx.subEvents.MS });
    const saved = await prisma().registration.findUniqueOrThrow({ where: { id: row.id } });
    expect(saved).toMatchObject({ status: 'APPROVED', entryId: entry.id, decisionNote: 'Chào mừng' });
    expect(saved.reviewedById).toBeTruthy();
    const [created] = await audits(entry.id, 'entry.create');
    const [approved] = await audits(row.id, 'registration.approve');
    expect(created?.requestId).toBeTruthy();
    expect(created?.requestId).toBe(approved?.requestId);
    const tags = await tagsSince(revalidate, startedAt, slug);
    expect([...tags].some((tag) => tag.toLowerCase() === `event-${slug}`.toLowerCase())).toBe(true);
    expect([...tags].some((tag) => tag.toLowerCase().includes(player.slug.toLowerCase()))).toBe(true);
    await approve(row.id).expect(409).expect((r) => expect(r.body.error.code).toBe('REGISTRATION_NOT_PENDING'));
  });

  it('creates the Pair only at approval of a doubles registration', async () => {
    const [a, b] = [await man('Đôi A'), await man('Đôi B')];
    const visitor = await owner(a);
    const md = await subEventOf('MD');
    const row = await pending(visitor, md, [a, b]);
    const where = { OR: [{ playerAId: { in: [a.id, b.id] } }, { playerBId: { in: [a.id, b.id] } }] };
    expect(await prisma().pair.count({ where })).toBe(0);
    await approve(row.id).expect(200);
    expect(await prisma().pair.count({ where })).toBe(1);
  });

  it('refuses a published draw (409, no entry) and warns on a draft draw', async () => {
    const [a, b] = [await man('Nhánh A'), await man('Nhánh B')];
    const visitor = await owner(a, b);
    const locked = await subEventOf('MS');
    const draw = await prisma().draw.create({ data: { subEventId: locked, kind: 'MAIN', randomSeed: 's', size: 4, status: 'PUBLISHED' } });
    const blocked = await pending(visitor, locked, [a]);
    const res = await approve(blocked.id).expect(409);
    expect(res.body.error.code).toBe('SUB_EVENT_DRAW_LOCKED');
    expect(await prisma().entry.count({ where: { subEventId: locked } })).toBe(0);
    expect((await prisma().registration.findUniqueOrThrow({ where: { id: blocked.id } })).status).toBe('PENDING');
    const listed = await getAs(`registrations?filter[subEventId]=${locked}`).expect(200);
    expect(listed.body.data[0]).toMatchObject({ id: blocked.id, drawLocked: true });
    await reject(blocked.id, { note: 'Đã chốt nhánh' }).expect(200);

    await prisma().draw.update({ where: { id: draw.id }, data: { status: 'DRAFT' } });
    const ok = await pending(visitor, locked, [b]);
    const done = await approve(ok.id).expect(200);
    expect(done.body.warnings).toContain('Nhánh nháp sẽ cần bốc lại');
  });

  it('enforces capacity (422 CAPACITY) until overrideReason, then audits the override', async () => {
    const [a, b] = [await man('Cap A'), await man('Cap B')];
    const visitor = await owner(a, b);
    const capped = await subEventOf('MS', 1);
    await approve((await pending(visitor, capped, [a])).id).expect(200);
    const second = await pending(visitor, capped, [b]);
    const full = await approve(second.id).expect(422);
    expect(full.body.error.issues).toEqual([expect.objectContaining({ code: 'CAPACITY' })]);
    const forced = await approve(second.id, { overrideReason: 'BTC cho thêm suất' }).expect(200);
    const entry = await prisma().entry.findUniqueOrThrow({ where: { id: forced.body.data.entryId } });
    expect(entry.eligibilityOverrideReason).toBe('BTC cho thêm suất');
    expect(await audits(entry.id, 'entry.override')).toHaveLength(1);
  });

  it('routes a GENDER flag through the same override path', async () => {
    const lady = await woman('Sai giới');
    const visitor = await owner(lady);
    const row = await pending(visitor, fx.subEvents.MS!, [lady], [{ code: 'GENDER', playerId: lady.id }]);
    const res = await approve(row.id).expect(422);
    expect(res.body.error.issues[0]).toMatchObject({ code: 'GENDER', playerId: lady.id });
    await approve(row.id, { overrideReason: 'Cho phép thi đấu' }).expect(200);
  });

  it('refuses when the claim was revoked, the competitor is already entered, and reactivates a withdrawn one', async () => {
    const gone = await man('Mất claim');
    const visitor = await owner(gone);
    const row = await pending(visitor, fx.subEvents.MS!, [gone]);
    await prisma().playerClaim.updateMany({ where: { publicUserId: visitor.id }, data: { status: 'REVOKED' } });
    expect((await approve(row.id).expect(409)).body.error.code).toBe('REGISTRANT_NOT_OWNER');

    const dup = await man('Trùng');
    const dupOwner = await owner(dup);
    await kit.admin.write('post', `${API}/sub-events/${fx.subEvents.MS}/entries`, adminCookie, { playerIds: [dup.id] }).expect(201);
    const dupRow = await pending(dupOwner, fx.subEvents.MS!, [dup]);
    expect((await approve(dupRow.id).expect(409)).body.error.code).toBe('ALREADY_ENTERED');

    const back = await man('Quay lại');
    const backOwner = await owner(back);
    const competitor = await prisma().competitor.create({ data: { type: 'PLAYER', playerId: back.id, displayName: back.fullName } });
    const old = await prisma().entry.create({ data: { subEventId: fx.subEvents.MS!, competitorId: competitor.id, status: 'WITHDRAWN' } });
    const backRow = await pending(backOwner, fx.subEvents.MS!, [back]);
    const res = await approve(backRow.id).expect(200);
    expect(res.body.data.entryId).toBe(old.id);
    expect((await prisma().entry.findUniqueOrThrow({ where: { id: old.id } })).status).toBe('CONFIRMED');
  });

  it('approves a re-registration after BTC withdrew the entry of an earlier approved one (entry shared by both rows)', async () => {
    const again = await man('Đăng ký lại');
    const visitor = await owner(again);
    const first = await pending(visitor, fx.subEvents.MS!, [again]);
    const entryId = (await approve(first.id).expect(200)).body.data.entryId as string;
    await kit.admin.write('patch', `${API}/entries/${entryId}`, adminCookie, { status: 'WITHDRAWN' }).expect(200);

    const second = await pending(visitor, fx.subEvents.MS!, [again]);
    const res = await approve(second.id).expect(200);
    expect(res.body.data.entryId).toBe(entryId);
    expect((await prisma().entry.findUniqueOrThrow({ where: { id: entryId } })).status).toBe('CONFIRMED');
    const rows = await prisma().registration.findMany({ where: { id: { in: [first.id, second.id] } } });
    expect(rows.map((row) => [row.status, row.entryId])).toEqual([['APPROVED', entryId], ['APPROVED', entryId]]);
  });

  it('rejects with a note, queues the id-only notice, and refuses a second decision', async () => {
    const player = await man('Từ chối');
    const visitor = await owner(player);
    const row = await pending(visitor, fx.subEvents.WS!, [player]);
    const res = await reject(row.id, { note: 'Sai nội dung' }).expect(200);
    expect(res.body.data.status).toBe('REJECTED');
    expect(await prisma().registration.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'REJECTED', decisionNote: 'Sai nội dung' });
    const job = await mailQueue.getJob(`pnotice-registration-${row.id}`);
    expect(job?.data).toEqual({ kind: 'REGISTRATION', id: row.id });
    expect((await reject(row.id).expect(409)).body.error.code).toBe('REGISTRATION_NOT_PENDING');
    expect((await approve(row.id).expect(409)).body.error.code).toBe('REGISTRATION_NOT_PENDING');
    await approve(randomUUID()).expect(404);
  });

  it('lists with the data-provider filter[...] params and counts pending per sub-event', async () => {
    const [a, b] = [await man('Lọc A'), await man('Lọc B')];
    const visitor = await owner(a, b);
    const sub = await subEventOf('MS');
    const first = await pending(visitor, sub, [a]);
    const second = await pending(visitor, sub, [b]);
    await reject(second.id).expect(200);

    const all = await getAs(`registrations?filter[subEventId]=${sub}&page=1&pageSize=10`).expect(200);
    expect(all.body.total).toBe(2);
    const open = await getAs(`registrations?filter[eventId]=${fx.eventId}&filter[subEventId]=${sub}&filter[status]=PENDING`).expect(200);
    expect(open.body.data).toHaveLength(1);
    expect(open.body.data[0]).toMatchObject({
      id: first.id,
      status: 'PENDING',
      drawLocked: false,
      registrant: { id: visitor.id, email: visitor.email },
      registrantOwns: expect.arrayContaining([a.id]),
      subEvent: { id: sub },
      players: [expect.objectContaining({ id: a.id, gender: 'MALE' })],
      entryId: null,
    });
    await getAs('registrations?filter[status]=BOGUS').expect(400);
    await getAs('registrations?filter[unknown]=1').expect(400);

    const counts = await getAs(`events/${fx.eventId}/registration-counts`).expect(200);
    expect(counts.body.data.find((row: { subEventId: string }) => row.subEventId === sub)).toEqual({ subEventId: sub, pending: 1 });
    await getAs(`events/${randomUUID()}/registration-counts`).expect(404);
  });
});
