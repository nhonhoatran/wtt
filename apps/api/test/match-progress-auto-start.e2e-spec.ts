import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { MatchApi } from './support/match-flow-helpers.js';

describe('save-progress starts a scheduled match (real Postgres)', () => {
  let kit: AuthTestKit;
  let fx: Fixtures;
  let api: MatchApi;
  let r1: { id: string; version: number }[];
  let notReadyId: string;

  const audit = (entityId: string, action: string) => kit.prisma.auditLog.findMany({ where: { entityId, action } });
  const save = (id: string, body: object) => api.post(`/matches/${id}/save-progress`, body);

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    api = new MatchApi(kit, await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' })));
    fx = await createEventFixtures(kit, adminCookie, ['MS']);
    await new DrawFixtureKit(kit, adminCookie, fx).addEntries(fx.subEvents.MS!, 0, 8);
    const created = await kit.write('post', `${API}/sub-events/${fx.subEvents.MS}/draws`, adminCookie, { kind: 'MAIN' }).expect(201);
    await kit.write('post', `${API}/draws/${created.body.data.id}/publish`, adminCookie, { expectedVersion: created.body.data.version }).expect(200);
    r1 = await kit.prisma.match.findMany({ where: { drawId: created.body.data.id, round: { number: 1 } }, orderBy: { orderInRound: 'asc' } });
    notReadyId = (await kit.prisma.match.findFirstOrThrow({ where: { drawId: created.body.data.id, round: { number: 2 } } })).id;
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    const matchIds = (await kit.prisma.match.findMany({ where: { eventId: fx?.eventId }, select: { id: true } })).map((m) => m.id);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: matchIds } } });
    await cleanupDraws(kit, Object.values(fx?.subEvents ?? {}), fx?.eventId);
    await cleanupFixtures(kit, fx);
    await kit.close();
  }, 60_000);

  it('the first saved game moves SCHEDULED to LIVE with one version bump and both audit rows', async () => {
    const m = r1[0]!;
    const games = [{ score1: 11, score2: 5 }];
    const res = await save(m.id, { expectedVersion: m.version, games });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'LIVE', version: m.version + 1 });
    expect(res.body.data.games).toEqual([{ number: 1, ...games[0] }]);
    const row = await kit.prisma.match.findUniqueOrThrow({ where: { id: m.id } });
    expect(row.startedAt).not.toBeNull();
    const [start] = await audit(m.id, 'match.start');
    expect(start!.after).toMatchObject({ status: 'LIVE', via: 'saveProgress' });
    expect(await audit(m.id, 'match.saveProgress')).toHaveLength(1);
  });

  it('an empty save on a scheduled match is still refused', async () => {
    const m = r1[1]!;
    expect((await save(m.id, { expectedVersion: m.version, games: [] })).status).toBe(409);
    expect(await kit.prisma.match.findUniqueOrThrow({ where: { id: m.id } })).toMatchObject({ status: 'SCHEDULED', startedAt: null });
  });

  it('a match that is not ready (sides unknown) cannot be started by saving', async () => {
    const m = await kit.prisma.match.findUniqueOrThrow({ where: { id: notReadyId } });
    const res = await save(m.id, { expectedVersion: m.version, games: [{ score1: 11, score2: 5 }] });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MATCH_NOT_READY');
    expect(await kit.prisma.game.count({ where: { matchId: m.id } })).toBe(0);
  });

  it('confirming a walkover straight from SCHEDULED still works', async () => {
    const m = r1[2]!;
    const res = await api.post(`/matches/${m.id}/confirm`, { expectedVersion: m.version, resultType: 'WALKOVER', winnerSide: 1, games: [] });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'OFFICIAL', resultType: 'WALKOVER' });
  });
});
