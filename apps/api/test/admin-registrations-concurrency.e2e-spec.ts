import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_ACCOUNT_ROUTES } from '@kamito/shared';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { cleanupAccountLinks, createClaim, createRegistration, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';

const ROUNDS = 5;

// This case repeats the approve/publish race several rounds; under a loaded full-suite run the 5 s default is not enough (W7 gate).
const HEAVY_CASE_TIMEOUT_MS = 15_000;

describe('admin registration approval concurrency (real Postgres)', () => {
  let kit: PublicAccountKit;
  let adminCookie: string;
  let fx: Fixtures;
  const visitorIds: string[] = [];
  const categoryIds: string[] = [];

  const prisma = () => kit.prisma;
  const approve = (id: string, body: object = {}) => kit.admin.write('post', `${API}/registrations/${id}/approve`, adminCookie, body);
  const man = (label: string) => createPlayer(kit.admin, adminCookie, fx, { fullName: `Nam ${label} ${fx.tag}`, gender: 'MALE' });

  async function owner(...players: { id: string }[]): Promise<Visitor> {
    const visitor = await kit.visitor('conc');
    visitorIds.push(visitor.id);
    for (const player of players) await createClaim(prisma(), { publicUserId: visitor.id, playerId: player.id, status: 'APPROVED' });
    return visitor;
  }
  const pending = (visitor: Visitor, subEventId: string, player: { id: string }) =>
    createRegistration(prisma(), { registrantId: visitor.id, subEventId, playerIds: [player.id] });

  async function singlesSubEvent(maxEntries?: number): Promise<string> {
    const category = await prisma().category.create({ data: { kind: 'OPEN', code: `C${randomUUID().slice(0, 6)}`, name: `Conc ${fx.tag}` } });
    categoryIds.push(category.id);
    const discipline = await prisma().discipline.findFirstOrThrow({ where: { code: 'MS' } });
    const res = await kit.admin
      .write('post', `${API}/events/${fx.eventId}/sub-events`, adminCookie, { disciplineId: discipline.id, categoryId: category.id, format: 'KNOCKOUT', ...(maxEntries && { maxEntries }) })
      .expect(201);
    return res.body.data.id as string;
  }

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    adminCookie = await kit.adminCookie();
    fx = await createEventFixtures(kit.admin, adminCookie, ['MS']);
    await openEventForRegistration(prisma(), fx.eventId);
  });

  afterAll(async () => {
    if (kit) {
      const ids = (await prisma().registration.findMany({ where: { registrantId: { in: visitorIds } }, select: { id: true } })).map((row) => row.id);
      await cleanupAccountLinks(prisma(), { publicUserIds: visitorIds });
      await prisma().auditLog.deleteMany({ where: { entityId: { in: ids } } });
      const subEvents = await prisma().subEvent.findMany({ where: { eventId: fx.eventId }, select: { id: true } });
      await prisma().draw.deleteMany({ where: { subEventId: { in: subEvents.map((row) => row.id) } } });
      await prisma().eventMatchCounter.deleteMany({ where: { eventId: fx.eventId } });
      await cleanupFixtures(kit.admin, fx);
      await prisma().category.deleteMany({ where: { id: { in: categoryIds } } });
      await kit.close();
    }
  });

  it('approve waits for an in-flight revoke of the registrant claim and then refuses (no entry for a revoked owner)', async () => {
    const subEventId = await singlesSubEvent();
    const player = await man('Revoke race');
    const visitor = await owner(player);
    const row = await pending(visitor, subEventId, player);
    const claim = await prisma().playerClaim.findFirstOrThrow({ where: { publicUserId: visitor.id, playerId: player.id } });

    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const holding = new Promise<void>((resolve) => (locked = resolve));
    // Stands in for a revoke that has locked the claim row but not committed yet.
    const revoke = prisma().$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "PlayerClaim" WHERE "id" = ${claim.id} FOR UPDATE`;
      locked();
      await gate;
      await tx.playerClaim.update({ where: { id: claim.id }, data: { status: 'REVOKED' } });
    });
    await holding;
    let settled = false;
    const approval = approve(row.id).then((res) => ((settled = true), res));
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(settled).toBe(false);
    release();
    await revoke;

    const res = await approval;
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('REGISTRANT_NOT_OWNER');
    expect(await prisma().entry.count({ where: { subEventId } })).toBe(0);
    expect((await prisma().registration.findUniqueOrThrow({ where: { id: row.id } })).status).toBe('PENDING');
  });

  it('approve racing the registrant cancel: exactly one wins and no orphan entry remains', async () => {
    const subEventId = await singlesSubEvent();
    for (let round = 0; round < ROUNDS; round++) {
      const player = await man(`Race ${round}`);
      const visitor = await owner(player);
      const row = await pending(visitor, subEventId, player);
      const [approved, cancelled] = await Promise.all([
        approve(row.id),
        kit.post(PUBLIC_ACCOUNT_ROUTES.cancel(row.id), {}, visitor.cookie),
      ]);
      expect([approved.status, cancelled.status].filter((status) => status === 200)).toHaveLength(1);
      const saved = await prisma().registration.findUniqueOrThrow({ where: { id: row.id } });
      const entries = await prisma().entry.count({ where: { subEventId, competitor: { playerId: player.id } } });
      if (approved.status === 200) {
        expect(saved).toMatchObject({ status: 'APPROVED' });
        expect(saved.entryId).toBeTruthy();
        expect(entries).toBe(1);
      } else {
        expect(approved.body.error.code).toBe('REGISTRATION_NOT_PENDING');
        expect(saved).toMatchObject({ status: 'CANCELLED', entryId: null });
        expect(entries).toBe(0);
      }
    }
  });

  it('two approvals with one slot left: one 200, one 422 CAPACITY', async () => {
    const subEventId = await singlesSubEvent(1);
    const [a, b] = [await man('Slot A'), await man('Slot B')];
    const visitor = await owner(a, b);
    const [first, second] = [await pending(visitor, subEventId, a), await pending(visitor, subEventId, b)];
    const results = await Promise.all([approve(first.id), approve(second.id)]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 422]);
    expect(results.find((res) => res.status === 422)?.body.error.issues[0].code).toBe('CAPACITY');
    expect(await prisma().entry.count({ where: { subEventId, status: 'CONFIRMED' } })).toBe(1);
  });

  it('approve racing a draw publish: no deadlock, both finish in time, state stays consistent', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const subEventId = await singlesSubEvent();
      const player = await man(`Pub ${round}`);
      const visitor = await owner(player);
      const row = await pending(visitor, subEventId, player);
      const draw = await prisma().draw.create({ data: { subEventId, kind: 'MAIN', randomSeed: `s${round}`, size: 4 } });
      await prisma().round.create({ data: { drawId: draw.id, scopeKey: 'S1', number: 1, code: 'SF' } });

      const started = Date.now();
      const [approved, published] = await Promise.all([
        approve(row.id),
        kit.admin.write('post', `${API}/draws/${draw.id}/publish`, adminCookie, { expectedVersion: draw.version }),
      ]);
      expect(Date.now() - started).toBeLessThan(10_000);
      expect(approved.status).toBeLessThan(500);
      expect(published.status).toBeLessThan(500);

      const saved = await prisma().registration.findUniqueOrThrow({ where: { id: row.id } });
      const entries = await prisma().entry.count({ where: { subEventId } });
      if (saved.status === 'APPROVED') {
        expect(approved.status).toBe(200);
        expect(entries).toBe(1);
      } else {
        expect(approved.body.error.code).toBe('SUB_EVENT_DRAW_LOCKED');
        expect(saved.status).toBe('PENDING');
        expect(entries).toBe(0);
        expect(published.status).toBe(200);
      }
    }
  }, HEAVY_CASE_TIMEOUT_MS);
});
