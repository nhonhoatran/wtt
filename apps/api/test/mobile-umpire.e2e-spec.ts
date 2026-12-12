import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { straightWin } from './support/match-flow-helpers.js';
import { setupLiveWorld, type LiveWorld } from './support/live-point-world.js';

const ROOT = '/api/v1/mobile/umpire/matches';
const tokenOf = (cookie: string) => cookie.slice(cookie.indexOf('=') + 1);

describe('native umpire routes reuse assignment, version and point contracts (real Postgres)', () => {
  let kit: AuthTestKit;
  let world: LiveWorld;
  let tokenA: string;
  let tokenB: string;
  const get = (path: string, token = tokenA) => kit.http.get(path).set('Authorization', `Bearer ${token}`);
  const post = (id: string, action: string, body: object, token = tokenA) =>
    kit.http.post(`${ROOT}/${id}/${action}`).set('Authorization', `Bearer ${token}`).send(body);

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    world = await setupLiveWorld(kit, 'POINT');
    tokenA = tokenOf(world.cookieA);
    tokenB = tokenOf(world.cookieB);
  }, 120_000);

  afterAll(async () => { await world?.sf.cleanup(); await kit?.close(); }, 120_000);

  it('lists scoped table assignments across events with bounded query/page and event labels', async () => {
    const page = await get(`${ROOT}?page=1&pageSize=2`).expect(200);
    expect(page.body).toMatchObject({ page: 1, pageSize: 2 });
    expect(page.body.data).toHaveLength(2);
    expect(page.body.data.every((item: { id: string }) => item.id !== world.tm.matchB)).toBe(true);
    expect(page.body.data[0]).toMatchObject({ eventId: world.sf.fx.eventId, eventTimezone: expect.any(String), eventName: expect.any(String), canEnter: true });
    const own = await get(`${ROOT}?eventId=${world.sf.fx.eventId}&q=%23${world.matchNoOf.get(world.tm.matchA)}`).expect(200);
    expect(own.body.data.map((item: { id: string }) => item.id)).toEqual([world.tm.matchA]);
    for (const query of ['page=0', 'pageSize=100001', 'status=DELETED', 'eventId=bad', 'filter[umpireId]=bad']) {
      await get(`${ROOT}?${query}`).expect(400);
    }
  });

  it('requires explicit bearer credentials on every private match operation', async () => {
    const id = world.matchD;
    for (const suffix of ['', '/live']) {
      await kit.http.get(`${ROOT}/${id}${suffix}`).expect(401);
      await kit.http.get(`${ROOT}/${id}${suffix}`).set('Cookie', world.cookieA).expect(401);
    }
    for (const action of ['start', 'points', 'save-progress', 'finish', 'confirm']) {
      await kit.http.post(`${ROOT}/${id}/${action}`).send({}).expect(401);
      await kit.http.post(`${ROOT}/${id}/${action}`).set('Cookie', world.cookieA)
        .set('Authorization', `Bearer ${tokenA}`).send({}).expect(401);
    }
    await kit.http.delete(`${ROOT}/${id}/finish`).expect(401);
    await kit.http.get(ROOT).expect(401);
  });

  it('denies detail/live/writes for another assignment and reflects direct overrides', async () => {
    for (const suffix of ['', '/live']) {
      const refused = await get(`${ROOT}/${world.tm.matchB}${suffix}`).expect(403);
      expect(refused.body.error.code).toBe('MATCH_NOT_ASSIGNED');
    }
    expect((await post(world.tm.matchB, 'start', { expectedVersion: 0 }).expect(403)).body.error.code).toBe('MATCH_NOT_ASSIGNED');
    await kit.prisma.match.update({ where: { id: world.matchC }, data: { umpireUserId: (await kit.prisma.session.findUniqueOrThrow({ where: { token: decodeURIComponent(tokenB).split('.')[0] } })).userId } });
    await get(`${ROOT}/${world.matchC}`).expect(403);
    await get(`${ROOT}/${world.matchC}`, tokenB).expect(200);
    await kit.prisma.match.update({ where: { id: world.matchC }, data: { umpireUserId: null } });
    await get(`${ROOT}/${world.matchC}`).expect(200);
    await get(`${ROOT}/bad-id`).expect(404);
  });

  it('keeps idempotent keys/sequence errors, reassignment and manual finish lock', async () => {
    const id = world.tm.matchA;
    const point = { clientKey: randomUUID(), expectedSeq: 0, gameNo: 1, action: 'POINT', side: 1 };
    const saved = await post(id, 'points', { items: [point] }).expect(200);
    expect(saved.body.data).toMatchObject({ lastSeq: 1, current: { gameNo: 1, score1: 1, score2: 0 } });
    expect((await post(id, 'points', { items: [point] }).expect(200)).body.data.lastSeq).toBe(1);
    const stale = await post(id, 'points', { items: [{ ...point, clientKey: randomUUID() }] }).expect(409);
    expect(stale.body.error).toMatchObject({ code: 'POINT_SEQ_CONFLICT', state: { lastSeq: 1 } });
    await post(id, 'finish', {}).expect(200);
    const finished = await post(id, 'points', { items: [{ ...point, expectedSeq: 1, clientKey: randomUUID() }] }).expect(409);
    expect(finished.body.error.code).toBe('MATCH_FINISHED');
    expect((await get(`${ROOT}/${id}/live`).expect(200)).body.data.status).toBe('LIVE');
    await kit.http.delete(`${ROOT}/${id}/finish`).set('Authorization', `Bearer ${tokenA}`).expect(200);
    await post(id, 'points', { items: [{ ...point, expectedSeq: 1, clientKey: randomUUID() }] }).expect(200);
    await kit.prisma.eventSessionTable.update({ where: { sessionId_tableId: { sessionId: world.tm.sessionId, tableId: world.tm.tableA } }, data: { umpireUserId: null } });
    expect((await post(id, 'points', { items: [{ ...point, expectedSeq: 2, clientKey: randomUUID() }] }).expect(403)).body.error.code).toBe('MATCH_NOT_ASSIGNED');
    await kit.prisma.eventSessionTable.update({ where: { sessionId_tableId: { sessionId: world.tm.sessionId, tableId: world.tm.tableA } }, data: { umpireUserId: world.umpA.id } });
  });

  it('runs GAME start/save/confirm with current version and freezes the assigned umpire', async () => {
    await world.mode('GAME');
    const id = world.matchC;
    const detail = (await get(`${ROOT}/${id}`).expect(200)).body.data;
    await post(id, 'start', { expectedVersion: detail.version }).expect(200);
    expect((await post(id, 'save-progress', { expectedVersion: detail.version, games: [] }).expect(409)).body.error.code).toBe('MATCH_VERSION_CONFLICT');
    const current = (await get(`${ROOT}/${id}`).expect(200)).body.data;
    const games = straightWin(current.format, 1);
    await post(id, 'save-progress', { expectedVersion: current.version, games: games.slice(0, 1) }).expect(200);
    const version = (await get(`${ROOT}/${id}`).expect(200)).body.data.version;
    await post(id, 'confirm', { expectedVersion: version, resultType: 'NORMAL', games }).expect(200);
    const confirmed = await get(`${ROOT}/${id}`).expect(200);
    expect(confirmed.body.data).toMatchObject({ status: 'OFFICIAL', umpire: { id: world.umpA.id } });
    expect((await get(`${ROOT}?status=OFFICIAL&q=%23${world.matchNoOf.get(id)}`).expect(200)).body.data[0].id).toBe(id);
    expect((await get(`${ROOT}?status=OPEN&q=%23${world.matchNoOf.get(id)}`).expect(200)).body.data).toEqual([]);
  });

  it('retains desk RBAC, rejects forbidden result types for umpires and hidden matches', async () => {
    expect((await post(world.matchD, 'confirm', { expectedVersion: 0, resultType: 'WALKOVER', winnerSide: 1, games: [] }).expect(403)).body.error.code).toBe('RESULT_TYPE_NOT_ALLOWED');
    await get(`${ROOT}/${world.tm.matchB}`, tokenOf(world.operatorCookie)).expect(200);
    await kit.prisma.match.update({ where: { id: world.matchD }, data: { isVoided: true } });
    await get(`${ROOT}/${world.matchD}`).expect(404);
    await get(`${ROOT}/${world.matchD}/live`).expect(404);
    await post(world.matchD, 'start', { expectedVersion: 0 }).expect(404);
    await kit.prisma.match.update({ where: { id: world.matchD }, data: { isVoided: false } });
  });

  it('never exposes BYE or unpublished matches through list, detail, live or writes', async () => {
    const row = await kit.prisma.match.findUniqueOrThrow({ where: { id: world.matchD } });
    const checkHidden = async () => {
      for (const suffix of ['', '/live']) await get(`${ROOT}/${row.id}${suffix}`).expect(404);
      for (const action of ['start', 'points', 'save-progress', 'finish', 'confirm'])
        await post(row.id, action, {}).expect(404);
      await kit.http.delete(`${ROOT}/${row.id}/finish`).set('Authorization', `Bearer ${tokenA}`).expect(404);
      const listed = await get(`${ROOT}?q=%23${row.matchNo}&eventId=${row.eventId}`).expect(200);
      expect(listed.body.data).toEqual([]);
    };
    await kit.prisma.match.update({ where: { id: row.id }, data: { resultType: 'BYE' } });
    try { await checkHidden(); }
    finally { await kit.prisma.match.update({ where: { id: row.id }, data: { resultType: row.resultType } }); }
    await kit.prisma.draw.update({ where: { id: row.drawId }, data: { status: 'DRAFT' } });
    try { await checkHidden(); }
    finally { await kit.prisma.draw.update({ where: { id: row.drawId }, data: { status: 'PUBLISHED' } }); }
  });

  it('rolls back the entire point batch when a later operation has a stale sequence', async () => {
    await world.mode('POINT');
    const id = world.matchD;
    const before = (await get(`${ROOT}/${id}/live`).expect(200)).body.data;
    const items = [1, 2].map((side) => ({ clientKey: randomUUID(), expectedSeq: before.lastSeq, gameNo: 1, action: 'POINT', side }));
    const conflict = await post(id, 'points', { items }).expect(409);
    expect(conflict.body.error).toMatchObject({ code: 'POINT_SEQ_CONFLICT', state: { lastSeq: before.lastSeq } });
    const after = (await get(`${ROOT}/${id}/live`).expect(200)).body.data;
    expect(after).toEqual(before);
    expect(after.recentKeys).not.toContain(items[0]!.clientKey);
  });

  it('completes a POINT match, confirms only a valid result and retains its frozen umpire', async () => {
    const id = world.matchD;
    const format = (await get(`${ROOT}/${id}`).expect(200)).body.data.format;
    const games = straightWin(format, 1);
    const items = games.map((game, index) => ({
      clientKey: randomUUID(), expectedSeq: index, gameNo: index + 1, action: 'SET', ...game,
    }));
    const result = (await post(id, 'points', { items }).expect(200)).body.data;
    expect(result).toMatchObject({ decided: true, current: null, lastSeq: items.length });
    expect((await post(id, 'points', { items }).expect(200)).body.data.lastSeq).toBe(items.length);
    await post(id, 'finish', {}).expect(200);
    expect((await get(`${ROOT}/${id}`).expect(200)).body.data.status).toBe('LIVE');
    const invalid = await post(id, 'confirm', {
      expectedVersion: result.version, resultType: 'NORMAL', games: [{ score1: 1, score2: 0 }],
    }).expect(422);
    expect(invalid.body.error.code).toBe('SCORE_INVALID');
    await post(id, 'confirm', { expectedVersion: result.version, resultType: 'NORMAL', games }).expect(200);
    const pair = { sessionId: world.tm.sessionId, tableId: world.tm.tableA };
    await kit.prisma.eventSessionTable.update({ where: { sessionId_tableId: pair }, data: { umpireUserId: null } });
    try {
      const official = (await get(`${ROOT}/${id}`).expect(200)).body.data;
      expect(official).toMatchObject({ status: 'OFFICIAL', umpire: { id: world.umpA.id, source: 'MATCH' } });
      const live = (await get(`${ROOT}/${id}/live`).expect(200)).body.data;
      expect(live).toMatchObject({ status: 'OFFICIAL', canEnter: false });
      expect((await post(id, 'points', { items: [{ ...items[0], clientKey: randomUUID(), expectedSeq: result.lastSeq }] }).expect(409)).body.error.code)
        .toBe('MATCH_STATE_INVALID');
    } finally {
      await kit.prisma.eventSessionTable.update({ where: { sessionId_tableId: pair }, data: { umpireUserId: world.umpA.id } });
    }
  });
});
