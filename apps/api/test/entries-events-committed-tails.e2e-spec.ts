import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { RANKING_RECOMPUTE_DELAYED, RankingEnqueueService } from '../src/modules/ranking-jobs/ranking-enqueue.service.js';
import { PUBLIC_REFRESH_DELAYED, RevalidationEnqueueService } from '../src/modules/revalidation/revalidation-enqueue.service.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';

/** Entry, event, sub-event, venue-table and player writes: one commit, response built from it, post-commit tail fail-soft. */
describe('entries and competition post-commit tails (real Postgres + Redis)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let password: string;
  let fx: Fixtures;
  const venueIds: string[] = [];
  const audits = (action: string, entityId: string) => kit.prisma.auditLog.count({ where: { action, entityId } });
  const failRefresh = () => vi.spyOn(kit.app.get(RevalidationEnqueueService), 'enqueue').mockRejectedValue(new Error('redis went away'));
  const failAfterBuild = () =>
    vi.spyOn(kit.app.get(RevalidationEnqueueService), 'enqueue').mockImplementation(async (build) => {
      await build();
      throw new Error('boom after build');
    });
  const failRanking = () => vi.spyOn(kit.app.get(RankingEnqueueService), 'enqueueRecompute').mockRejectedValue(new Error('ranking queue gone'));
  const player = (label: string, gender: 'MALE' | 'FEMALE' = 'MALE') => createPlayer(kit, cookie, fx, { fullName: `Tail ${label} ${fx.tag}`, gender });
  const enter = async (subEventId: string, playerId: string) =>
    (await kit.write('post', `${API}/sub-events/${subEventId}/entries`, cookie, { playerIds: [playerId] }).expect(201)).body.data as { id: string };

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const admin = await kit.createUser({ role: 'ADMIN' });
    password = admin.password;
    cookie = await kit.signIn(admin);
    fx = await createEventFixtures(kit, cookie, ['MS', 'WS']);
  }, 90_000);

  afterEach(() => vi.restoreAllMocks());

  afterAll(async () => {
    if (kit) {
      const tables = await kit.prisma.venueTable.findMany({ where: { venueId: { in: venueIds } }, select: { id: true } });
      await kit.prisma.venue.deleteMany({ where: { id: { in: venueIds } } });
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: [...venueIds, ...tables.map((row) => row.id)] } } });
      await cleanupFixtures(kit, fx);
      await kit.close();
    }
  }, 60_000);

  it('entry create: a rejected refresh keeps the 201 view with a warning; the tag-builder failure behaves the same', async () => {
    const first = await player('create');
    const spy = failRefresh();
    const res = await kit.write('post', `${API}/sub-events/${fx.subEvents.MS}/entries`, cookie, { playerIds: [first.id] });
    spy.mockRestore();
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({ data: { status: 'CONFIRMED' }, warnings: [PUBLIC_REFRESH_DELAYED] });
    expect(await audits('entry.create', res.body.data.id)).toBe(1);
    const second = await player('create2');
    failAfterBuild();
    const built = await kit.write('post', `${API}/sub-events/${fx.subEvents.MS}/entries`, cookie, { playerIds: [second.id] });
    expect(built.status).toBe(201);
    expect(built.body.warnings).toEqual([PUBLIC_REFRESH_DELAYED]);
  });

  it('entry withdraw: a failed ranking enqueue keeps the commit, dirty mark and audit; a repeat is a no-op', async () => {
    const entry = await enter(fx.subEvents.WS!, (await player('withdraw', 'FEMALE')).id);
    failRanking();
    const res = await kit.write('patch', `${API}/entries/${entry.id}`, cookie, { status: 'WITHDRAWN' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ data: { status: 'WITHDRAWN' }, warnings: [RANKING_RECOMPUTE_DELAYED] });
    expect((await kit.prisma.subEvent.findUniqueOrThrow({ where: { id: fx.subEvents.WS } })).rankingDirtyAt).not.toBeNull();
    vi.restoreAllMocks();
    const again = await kit.write('patch', `${API}/entries/${entry.id}`, cookie, { status: 'WITHDRAWN' }).expect(200);
    expect(again.body.warnings).toEqual([]);
    expect(await audits('entry.update', entry.id)).toBe(1);
  });

  it('entry bulk withdraw: a refresh failure after the tags are built still answers 200 once, and the retry updates nothing', async () => {
    const a = await enter(fx.subEvents.MS!, (await player('bulkA')).id);
    const b = await enter(fx.subEvents.MS!, (await player('bulkB')).id);
    failAfterBuild();
    const res = await kit.write('post', `${API}/entries/bulk`, cookie, { ids: [a.id, b.id], action: 'withdraw' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ data: { updated: 2 }, warnings: [PUBLIC_REFRESH_DELAYED] });
    vi.restoreAllMocks();
    const retry = await kit.write('post', `${API}/entries/bulk`, cookie, { ids: [a.id, b.id], action: 'withdraw' }).expect(200);
    expect(retry.body).toEqual({ data: { updated: 0 }, warnings: [] });
    expect(await audits('entry.update', a.id)).toBe(1);
  });

  it('event publish and cancel: refresh and ranking failures never turn the committed flip into a 500; a repeat audits nothing', async () => {
    const refresh = failRefresh();
    const published = await kit.write('post', `${API}/events/${fx.eventId}/publish`, cookie);
    refresh.mockRestore();
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    expect(published.body.warnings).toEqual([PUBLIC_REFRESH_DELAYED]);
    expect((await kit.prisma.event.findUniqueOrThrow({ where: { id: fx.eventId } })).publishStatus).toBe('PUBLISHED');
    await kit.write('post', `${API}/events/${fx.eventId}/publish`, cookie).expect(200);
    expect(await audits('event.publish', fx.eventId)).toBe(1);
    failRanking();
    const cancelled = await kit.write('post', `${API}/events/${fx.eventId}/cancel`, cookie);
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(cancelled.body.warnings).toEqual([RANKING_RECOMPUTE_DELAYED]);
    expect(await audits('event.cancel', fx.eventId)).toBe(1);
    vi.restoreAllMocks();
    await kit.write('post', `${API}/events/${fx.eventId}/uncancel`, cookie).expect(200);
    await kit.write('post', `${API}/events/${fx.eventId}/unpublish`, cookie).expect(200);
  });

  it('sub-event update and delete: a failed refresh keeps the committed change with a warning', async () => {
    const spy = failRefresh();
    const updated = await kit.write('patch', `${API}/events/${fx.eventId}/sub-events/${fx.subEvents.WS}`, cookie, { maxEntries: 32 });
    expect(updated.status, JSON.stringify(updated.body)).toBe(200);
    expect(updated.body.warnings).toEqual([PUBLIC_REFRESH_DELAYED]);
    expect((await kit.prisma.subEvent.findUniqueOrThrow({ where: { id: fx.subEvents.WS } })).maxEntries).toBe(32);
    spy.mockRestore();
    const extra = await kit.prisma.discipline.findFirstOrThrow({ where: { code: 'XD' } });
    const created = await kit.write('post', `${API}/events/${fx.eventId}/sub-events`, cookie, { disciplineId: extra.id, format: 'KNOCKOUT' }).expect(201);
    failRefresh();
    const removed = await kit.write('delete', `${API}/events/${fx.eventId}/sub-events/${created.body.data.id}`, cookie);
    expect(removed.status, JSON.stringify(removed.body)).toBe(200);
    expect(removed.body).toMatchObject({ data: { id: created.body.data.id }, warnings: [PUBLIC_REFRESH_DELAYED] });
    expect(await audits('subEvent.delete', created.body.data.id)).toBe(1);
  });

  it('venue table update: a failed refresh keeps the 200 view with a warning and one audit row', async () => {
    const venue = await kit.write('post', `${API}/venues`, cookie, { name: `Tail venue ${fx.tag}` }).expect(201);
    venueIds.push(venue.body.data.id);
    const table = (await kit.write('post', `${API}/venues/${venue.body.data.id}/tables`, cookie, { code: 'T1' }).expect(201)).body.data;
    failRefresh();
    const res = await kit.write('patch', `${API}/venues/${venue.body.data.id}/tables/${table.id}`, cookie, { displayName: 'Centre' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ data: { id: table.id, displayName: 'Centre' }, warnings: [PUBLIC_REFRESH_DELAYED] });
    expect(await audits('venueTable.update', table.id)).toBe(1);
  });

  it('player create and update: a failing read after the commit no longer turns the committed write into a 500', async () => {
    const prisma = kit.app.get(PrismaService);
    const spy = vi.spyOn(prisma.player, 'findUnique').mockRejectedValue(new Error('replica down'));
    const res = await kit.write('post', `${API}/players`, cookie, { fullName: `Read fault ${fx.tag}`, gender: 'MALE', birthYear: 2000 });
    spy.mockRestore();
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    fx.playerIds.push(res.body.data.id);
    expect(res.body.data).toMatchObject({ fullName: `Read fault ${fx.tag}` });
    expect(await audits('player.create', res.body.data.id)).toBe(1);
    // The update reads the profile once before its transaction; every later read from outside the transaction fails.
    const original = prisma.player.findUnique.bind(prisma.player);
    let reads = 0;
    const again = vi.spyOn(prisma.player, 'findUnique').mockImplementation(((args: never) => {
      if (++reads === 1) return original(args);
      throw new Error('replica down');
    }) as never);
    const patched = await kit.write('patch', `${API}/players/${res.body.data.id}`, cookie, { club: `Club ${fx.tag}` });
    again.mockRestore();
    expect(patched.status, JSON.stringify(patched.body)).toBe(200);
    expect(patched.body.data.club).toBe(`Club ${fx.tag}`);
  });

  it('player merge: a failed refresh keeps the merge with a warning, and a retry conflicts without a second audit', async () => {
    const target = await player('mergeT');
    const source = await player('mergeS');
    await kit.write('post', '/api/v1/auth/step-up', cookie, { password }).expect(200);
    failRefresh();
    const res = await kit.write('post', `${API}/players/merge`, cookie, { targetId: target.id, sourceId: source.id, reason: 'duplicate profile' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.warnings).toEqual([PUBLIC_REFRESH_DELAYED]);
    expect((await kit.prisma.player.findUniqueOrThrow({ where: { id: source.id } })).mergedIntoId).toBe(target.id);
    vi.restoreAllMocks();
    await kit.write('post', `${API}/players/merge`, cookie, { targetId: target.id, sourceId: source.id, reason: 'duplicate profile' }).expect(409);
    expect(await audits('player.merge', target.id)).toBe(1);
  });
});
