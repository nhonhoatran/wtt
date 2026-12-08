import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { gameTo, Phone, point } from './support/live-point-phone.js';
import { setupLiveWorld, type LiveWorld } from './support/live-point-world.js';

describe('point-by-point live scoring: log, games and undo (real Postgres)', () => {
  let kit: AuthTestKit;
  let w: LiveWorld;
  let sf: LiveWorld['sf'];
  let tm: LiveWorld['tm'];
  let adminCookie: string;
  let cookieA: string;
  let matchC: string;
  let matchD: string;
  let target: number;
  const row = (id: string) => kit.prisma.match.findUniqueOrThrow({ where: { id } });
  const audit = (entityId: string, action: string) => kit.prisma.auditLog.findMany({ where: { entityId, action } });
  const phone = (id: string, cookie = cookieA) => new Phone(kit, cookie, id);

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    w = await setupLiveWorld(kit, 'GAME');
    ({ sf, tm, adminCookie, cookieA, matchC, matchD, target } = w);
  }, 120_000);

  afterAll(async () => {
    await sf?.cleanup();
    await kit?.close();
  }, 120_000);

  it('a GAME event refuses points and reports mode GAME', async () => {
    const res = await phone(tm.matchA).send(point(1, 1));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('LIVE_SCORING_OFF');
    const state = (await kit.get(`${API}/matches/${tm.matchA}/live`, cookieA).expect(200)).body.data;
    expect(state).toMatchObject({ mode: 'GAME', canEnter: false });
    expect(await kit.prisma.matchPoint.count({ where: { matchId: tm.matchA } })).toBe(0);
  });

  it('the event switch is set through PATCH /admin/events/:id and audited; the default stays GAME', async () => {
    const before = (await kit.get(`${API}/events/${sf.fx.eventId}`, adminCookie).expect(200)).body.data;
    expect(before.liveScoringMode).toBe('GAME');
    expect((await kit.write('patch', `${API}/events/${sf.fx.eventId}`, adminCookie, { liveScoringMode: 'LASER' })).status).toBe(422);
    const res = await kit.write('patch', `${API}/events/${sf.fx.eventId}`, adminCookie, { liveScoringMode: 'POINT' }).expect(200);
    expect(res.body.data.liveScoringMode).toBe('POINT');
    const [log] = await audit(sf.fx.eventId, 'event.update');
    expect(log!.after).toMatchObject({ liveScoringMode: 'POINT' });
  });

  it('the first point starts the match (audit via points); a full game writes one Game row, one version bump, one saveProgress audit', async () => {
    const p = phone(tm.matchA);
    const first = await p.send(point(1, 1));
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({ mode: 'POINT', status: 'LIVE', current: { gameNo: 1, score1: 1, score2: 0 }, lastSeq: 1, canEnter: true });
    const [start] = await audit(tm.matchA, 'match.start');
    expect(start!.after).toMatchObject({ status: 'LIVE', via: 'points' });
    const started = await row(tm.matchA);
    expect(started.startedAt).not.toBeNull();
    expect(await audit(tm.matchA, 'match.saveProgress')).toHaveLength(0);

    // 2 more points for side 1, then 2 for side 2, none of them ends the game: no Game row, no version bump
    await p.send([...point(1, 1, 2), ...point(1, 2, 2)]);
    expect(await kit.prisma.game.count({ where: { matchId: tm.matchA } })).toBe(0);
    expect((await row(tm.matchA)).version).toBe(started.version);

    const done = await p.send(point(1, 1, target - 3));
    expect(done.status).toBe(200);
    expect(done.body.data.games).toEqual([{ number: 1, score1: target, score2: 2 }]);
    expect(done.body.data.current).toEqual({ gameNo: 2, score1: 0, score2: 0 });
    expect((await row(tm.matchA)).version).toBe(started.version + 1);
    expect(await kit.prisma.game.findMany({ where: { matchId: tm.matchA } })).toHaveLength(1);
    const [saved] = await audit(tm.matchA, 'match.saveProgress');
    expect(saved!.after).toMatchObject({ via: 'points', games: [{ score1: target, score2: 2 }] });
  });

  it('replaying the same batch returns the same state and writes nothing', async () => {
    const p = phone(tm.matchA);
    await p.sync();
    const items = p.items(point(2, 2, 3));
    const first = await p.sendItems(items);
    const version = (await row(tm.matchA)).version;
    const rows = await kit.prisma.matchPoint.count({ where: { matchId: tm.matchA } });
    const again = await p.sendItems(items);
    expect(again.status).toBe(200);
    expect(again.body.data).toEqual(first.body.data);
    expect(await kit.prisma.matchPoint.count({ where: { matchId: tm.matchA } })).toBe(rows);
    expect((await row(tm.matchA)).version).toBe(version);
  });

  it('a stale expectedSeq or wrong game number is a 409 that carries the current state', async () => {
    const p = phone(tm.matchA);
    const now = await p.sync();
    const stale = await p.sendItems(p.items(point(2, 1), now.lastSeq - 1));
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({ code: 'POINT_SEQ_CONFLICT', state: { lastSeq: now.lastSeq, current: now.current } });
    const wrongGame = await p.send(point(5, 1));
    expect(wrongGame.status).toBe(409);
    expect(wrongGame.body.error.code).toBe('POINT_SEQ_CONFLICT');
  });

  it('a batch is all or nothing: a bad item rolls the earlier ones back', async () => {
    const p = phone(tm.matchA);
    const now = await p.sync();
    const items = p.items([...point(2, 1, 2), { action: 'UNDO', gameNo: 2 }, ...point(2, 1, 1)], now.lastSeq);
    items[3]!.expectedSeq += 7;
    const res = await p.sendItems(items);
    expect(res.status).toBe(409);
    expect(await kit.prisma.matchPoint.count({ where: { matchId: tm.matchA } })).toBe(now.lastSeq);
  });

  it('undo takes back the last point and, across a game end, the saved Game row', async () => {
    const p = phone(matchC);
    expect((await p.send(gameTo(1, 1, target, 4))).status).toBe(200);
    expect(await kit.prisma.game.count({ where: { matchId: matchC } })).toBe(1);
    const undone = await p.send([{ action: 'UNDO', gameNo: 1 }]);
    expect(undone.status).toBe(200);
    expect(undone.body.data.games).toEqual([]);
    expect(undone.body.data.current).toEqual({ gameNo: 1, score1: target - 1, score2: 4 });
    expect(await kit.prisma.game.count({ where: { matchId: matchC } })).toBe(0);
    const marked = await kit.prisma.matchPoint.findMany({ where: { matchId: matchC, undoneAt: { not: null } } });
    expect(marked).toHaveLength(1);
    // undo until the log has nothing left to take back
    for (let i = 0; i < target - 1 + 4; i++) expect((await p.send([{ action: 'UNDO', gameNo: 1 }])).status).toBe(200);
    const empty = await p.send([{ action: 'UNDO', gameNo: 1 }]);
    expect(empty.status).toBe(409);
    expect(empty.body.error.code).toBe('NOTHING_TO_UNDO');
  });

  it('a SET fixes the current score, is audited, and a SET that completes a game ends it; an overrun is refused', async () => {
    const p = phone(matchD);
    const set = await p.send([{ action: 'SET', gameNo: 1, score1: 6, score2: 8 }]);
    expect(set.status).toBe(200);
    expect(set.body.data.current).toEqual({ gameNo: 1, score1: 6, score2: 8 });
    const [setAudit] = await audit(matchD, 'match.point.set');
    expect(setAudit!.after).toMatchObject({ gameNo: 1, score1: 6, score2: 8 });
    expect((await p.send(point(1, 2, 1))).body.data.current).toEqual({ gameNo: 1, score1: 6, score2: 9 });
    const over = await p.send([{ action: 'SET', gameNo: 1, score1: target + 5, score2: 0 }]);
    expect(over.status).toBe(422);
    expect(over.body.error.code).toBe('SCORE_INVALID');
    const ended = await p.send([{ action: 'SET', gameNo: 1, score1: target, score2: 3 }]);
    expect(ended.body.data.games).toEqual([{ number: 1, score1: target, score2: 3 }]);
  });

});
