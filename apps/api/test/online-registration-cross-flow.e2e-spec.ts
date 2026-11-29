import { Queue } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_ACCOUNT_ROUTES, PUBLIC_MAIL_QUEUE } from '@kamito/shared';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { cleanupAccountLinks, createClaim, createNewProfileClaim, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { openRevalidateQueue, recentJobs, removeOwn, tagsSince } from './support/revalidate-queue-probe.js';

const R = PUBLIC_ACCOUNT_ROUTES;
const ROUNDS = 5;
const RACE_BUDGET_MS = 10_000;
const DOB = '2010-05-04';

describe('online registration: cross-flow races and end-to-end journeys (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let admin: string;
  let fx: Fixtures;
  let slug: string;
  let mailQueue: Queue;
  let revalidate: Queue;
  const startedAt = Date.now();
  const visitors: Visitor[] = [];
  const mailJobIds: string[] = [];

  const mine = async (label: string) => { const v = await kit.visitor(label); visitors.push(v); return v; };
  const man = async (label: string) => {
    const created = await createPlayer(kit.admin, admin, fx, { fullName: `Cross ${label} ${fx.tag}`, gender: 'MALE' });
    await kit.prisma.player.update({ where: { id: created.id }, data: { isPublicProfile: true } });
    return created;
  };
  const merge = (targetId: string, sourceId: string) => kit.admin.write('post', `${API}/players/merge`, admin, { targetId, sourceId, reason: 'Kiểm tra liên luồng' });
  const decide = (path: string, body: object = {}) => kit.admin.write('post', `${API}/${path}`, admin, body);
  const submit = (v: Visitor, code: string, playerIds: string[]) => kit.post(R.registrations, { subEventId: fx.subEvents[code], playerIds, locale: 'vi' }, v.cookie);
  /** Runs the calls in parallel and returns their results with the wall time. */
  async function race<T extends unknown[]>(...calls: { [K in keyof T]: () => PromiseLike<T[K]> }): Promise<{ results: T; ms: number }> {
    const start = Date.now();
    const results = (await Promise.all(calls.map((call) => call()))) as T;
    return { results, ms: Date.now() - start };
  }
  /** At most one APPROVED claim per player, over every claim this spec created. */
  async function expectSingleOwner() {
    const approved = await kit.prisma.playerClaim.groupBy({ by: ['playerId'], where: { status: 'APPROVED', publicUserId: { in: visitors.map((v) => v.id) }, playerId: { not: null } }, _count: true });
    expect(approved.filter((row) => row._count > 1)).toEqual([]);
  }
  async function noticeJob(kind: 'CLAIM' | 'REGISTRATION', id: string) {
    const jobId = `pnotice-${kind.toLowerCase()}-${id}`;
    mailJobIds.push(jobId);
    const job = await mailQueue.getJob(jobId);
    expect(job, jobId).toBeTruthy();
    expect(job!.data).toEqual({ kind, id });
    return JSON.stringify(job!.asJSON());
  }

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    const staff = await kit.admin.createUser({ role: 'ADMIN' });
    admin = await kit.admin.signIn(staff);
    await kit.admin.write('post', '/api/v1/auth/step-up', admin, { password: staff.password }).expect(200);
    fx = await createEventFixtures(kit.admin, admin, ['MS', 'MD']);
    await openEventForRegistration(kit.prisma, fx.eventId);
    slug = (await kit.prisma.event.findUniqueOrThrow({ where: { id: fx.eventId }, select: { slug: true } })).slug;
    mailQueue = new Queue(PUBLIC_MAIL_QUEUE, { connection: { url: process.env.REDIS_URL }, prefix: process.env.QUEUE_PREFIX });
    revalidate = openRevalidateQueue();
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      const ids = visitors.map((v) => v.id);
      const claims = await kit.prisma.playerClaim.findMany({ where: { publicUserId: { in: ids } }, select: { id: true, playerId: true } });
      const regs = await kit.prisma.registration.findMany({ where: { registrantId: { in: ids } }, select: { id: true } });
      await Promise.all([...claims.map((c) => `pnotice-claim-${c.id}`), ...regs.map((r) => `pnotice-registration-${r.id}`), ...mailJobIds].map((id) => mailQueue.remove(id).catch(() => undefined)));
      await Promise.all([removeOwn(revalidate, startedAt, slug), removeOwn(revalidate, startedAt, fx.tag)]).catch(() => undefined);
      await cleanupAccountLinks(kit.prisma, { publicUserIds: ids });
      fx.playerIds.push(...claims.flatMap((c) => (c.playerId ? [c.playerId] : [])));
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: [...claims.map((c) => c.id), ...regs.map((r) => r.id)] } } });
      await cleanupFixtures(kit.admin, fx);
    } finally {
      await Promise.all([mailQueue.close(), revalidate.close()]);
      await kit.close();
    }
  }, 120_000);

  it('(a) merge racing a visitor submit on the source never leaves a PENDING registration on a merged player', async () => {
    const mergedIds: string[] = [];
    for (let round = 0; round < ROUNDS; round += 1) {
      const [target, source, v] = [await man(`a-t${round}`), await man(`a-s${round}`), await mine(`a${round}`)];
      await createClaim(kit.prisma, { publicUserId: v.id, playerId: source.id, status: 'APPROVED' });
      const { results: [merged, submitted], ms } = await race(() => merge(target.id, source.id), () => submit(v, 'MS', [source.id]));
      expect(ms).toBeLessThan(RACE_BUDGET_MS);
      expect(merged.status).toBe(200);
      mergedIds.push(source.id);
      if (submitted.status !== 201) expect(['PLAYER_UNAVAILABLE', 'PLAYER_NOT_OWNED']).toContain(submitted.body.error.code);
    }
    const pendingOnMerged = await kit.prisma.registration.count({ where: { status: 'PENDING', OR: [{ playerAId: { in: mergedIds } }, { playerBId: { in: mergedIds } }] } });
    expect(pendingOnMerged).toBe(0);
  }, 120_000);

  it('(b) merge racing the approval of a claim on the source: no deadlock, one owner per player', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const [target, source, v] = [await man(`b-t${round}`), await man(`b-s${round}`), await mine(`b${round}`)];
      const claim = await createClaim(kit.prisma, { publicUserId: v.id, playerId: source.id });
      const { results: [merged, approved], ms } = await race(() => merge(target.id, source.id), () => decide(`player-claims/${claim.id}/approve`));
      expect(ms).toBeLessThan(RACE_BUDGET_MS);
      expect([merged.status, approved.status].filter((s) => s >= 500)).toEqual([]);
      expect(merged.status).toBe(200);
      expect([200, 409]).toContain(approved.status);
      const stored = await kit.prisma.playerClaim.findUniqueOrThrow({ where: { id: claim.id }, include: { player: { select: { mergedIntoId: true } } } });
      if (stored.status === 'APPROVED') expect(stored.player?.mergedIntoId).toBeNull();
    }
    await expectSingleOwner();
  }, 120_000);

  it('(c) claim -> approve -> singles and doubles -> approve ends in CONFIRMED entries with id-only notice jobs', async () => {
    const v = await mine('c');
    const [own, partner] = [await man('c-own'), await man('c-partner')];
    const found = await kit.get(`${R.lookup}?q=${encodeURIComponent(own.fullName)}&purpose=claim`, v.cookie).expect(200);
    expect(found.body.data.map((row: { id: string }) => row.id)).toEqual([own.id]);
    const claim = (await kit.post(R.claims, { playerId: own.id, locale: 'vi' }, v.cookie).expect(201)).body.data;
    await decide(`player-claims/${claim.id}/approve`).expect(200);
    const payloads = [await noticeJob('CLAIM', claim.id)];
    expect((await kit.get(R.registrationContext(slug), v.cookie).expect(200)).body.data.myPlayers.map((p: { id: string }) => p.id)).toEqual([own.id]);

    const singles = (await submit(v, 'MS', [own.id]).expect(201)).body.data;
    const doubles = (await submit(v, 'MD', [own.id, partner.id]).expect(201)).body.data;
    for (const registration of [singles, doubles]) {
      const approved = await decide(`registrations/${registration.id}/approve`).expect(200);
      const entry = await kit.prisma.entry.findUniqueOrThrow({ where: { id: approved.body.data.entryId } });
      expect(entry.status).toBe('CONFIRMED');
      payloads.push(await noticeJob('REGISTRATION', registration.id));
    }
    const tags = await tagsSince(revalidate, startedAt, slug);
    expect([...tags].some((tag) => tag.toLowerCase().includes(`event-${slug}`.toLowerCase()))).toBe(true);
    expect([...tags].some((tag) => tag.toLowerCase().includes(own.slug.toLowerCase()))).toBe(true);
    for (const payload of payloads) expect(payload).not.toMatch(/birthDate|2010-05-04|Cross/);
  }, 60_000);

  it('(d) newcomer: new-profile request -> create-player (edited club) -> private Player -> register -> approve -> CONFIRMED', async () => {
    const v = await mine('d');
    const fullName = `Newcomer ${fx.tag}`;
    const created = (await kit.post(R.newProfile, { fullName, gender: 'MALE', birthDate: DOB, club: 'CLB Cũ', locale: 'vi' }, v.cookie).expect(201)).body.data;
    expect(created).toMatchObject({ kind: 'NEW_PROFILE', status: 'PENDING', player: null });
    const made = await decide(`player-claims/${created.id}/create-player`, { fullName, gender: 'MALE', birthDate: DOB, club: 'CLB Mới' }).expect(200);
    const playerId = made.body.data.playerId as string;
    fx.playerIds.push(playerId);
    const row = await kit.prisma.player.findUniqueOrThrow({ where: { id: playerId } });
    expect(row).toMatchObject({ isPublicProfile: false, noindex: true, club: 'CLB Mới' });
    expect(await kit.prisma.auditLog.count({ where: { entityId: playerId, action: 'player.create' } })).toBe(1);
    expect([...(await tagsSince(revalidate, startedAt, row.slug))].some((tag) => tag.toLowerCase().includes(row.slug.toLowerCase()))).toBe(true);
    const payload = await noticeJob('CLAIM', created.id);

    const context = (await kit.get(R.registrationContext(slug), v.cookie).expect(200)).body.data;
    expect(context.myPlayers).toEqual([{ id: playerId, name: fullName, club: 'CLB Mới' }]);
    const registration = (await submit(v, 'MS', [playerId]).expect(201)).body.data;
    const approved = await decide(`registrations/${registration.id}/approve`).expect(200);
    expect((await kit.prisma.entry.findUniqueOrThrow({ where: { id: approved.body.data.entryId } })).status).toBe('CONFIRMED');
    const registrationPayload = await noticeJob('REGISTRATION', registration.id);
    for (const text of [payload, registrationPayload]) expect(text).not.toMatch(/birthDate|2010-05-04|Newcomer|CLB/);
    const revalidateJobs = (await recentJobs(revalidate)).filter((job) => job.timestamp >= startedAt).map((job) => JSON.stringify(job.asJSON()));
    expect(revalidateJobs.filter((text) => /birthDate|2010-05-04/.test(text))).toEqual([]);
  }, 60_000);

  it('(e) link racing a merge of the linked target: no deadlock, no owner clash, no link to a merged player', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const [survivor, linked, v] = [await man(`e-t${round}`), await man(`e-s${round}`), await mine(`e${round}`)];
      const claim = await createNewProfileClaim(kit.prisma, { publicUserId: v.id, fullName: `Linker ${round} ${fx.tag}`, birthDate: new Date(`${DOB}T00:00:00.000Z`) });
      const { results: [linkRes, mergeRes], ms } = await race(() => decide(`player-claims/${claim.id}/link`, { playerId: linked.id }), () => merge(survivor.id, linked.id));
      expect(ms).toBeLessThan(RACE_BUDGET_MS);
      expect([linkRes.status, mergeRes.status].filter((s) => s >= 500)).toEqual([]);
      expect([200, 409]).toContain(linkRes.status);
      expect([200, 409]).toContain(mergeRes.status);
      const stored = await kit.prisma.playerClaim.findUniqueOrThrow({ where: { id: claim.id }, include: { player: { select: { mergedIntoId: true } } } });
      if (stored.status === 'APPROVED') expect(stored.player?.mergedIntoId).toBeNull();
    }
    await expectSingleOwner();
  }, 120_000);
});
