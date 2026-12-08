import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { gameTo, Phone, point } from './support/live-point-phone.js';
import { setupLiveWorld, type LiveWorld } from './support/live-point-world.js';

describe('live point scoring guards: switch lock, drift, desk correction, scope (real Postgres)', () => {
  let kit: AuthTestKit;
  let w: LiveWorld;

  const row = (id: string) => kit.prisma.match.findUniqueOrThrow({ where: { id } });
  const phone = (id: string, cookie = w.cookieA) => new Phone(kit, cookie, id);
  const desk = async (id: string, action: string, body: object = {}) =>
    kit.write('post', `${API}/matches/${id}/${action}`, w.operatorCookie, { expectedVersion: (await row(id)).version, ...body });
  const patchMode = (liveScoringMode: string) => kit.write('patch', `${API}/events/${w.sf.fx.eventId}`, w.adminCookie, { liveScoringMode });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    w = await setupLiveWorld(kit, 'POINT');
  }, 120_000);

  afterAll(async () => {
    await w?.sf.cleanup();
    await kit?.close();
  }, 120_000);

  it('the event switch is refused while a match is LIVE, and moves once none is', async () => {
    const p = phone(w.tm.matchA);
    expect((await p.send(point(1, 1, 2))).status).toBe(200);
    const locked = await patchMode('GAME');
    expect(locked.status).toBe(409);
    expect(locked.body.error.code).toBe('LIVE_SCORING_MODE_LOCKED');
    expect((await kit.prisma.event.findUniqueOrThrow({ where: { id: w.sf.fx.eventId } })).liveScoringMode).toBe('POINT');
    expect((await patchMode('POINT')).status).toBe(200);
    expect((await desk(w.tm.matchA, 'un-start')).status).toBe(200);
    expect((await patchMode('GAME')).status).toBe(200);
    expect((await patchMode('POINT')).status).toBe(200);
  });

  it('when the log says the game is over but no Game row holds it, points are refused with the state; a SET repairs it', async () => {
    const p = phone(w.matchC);
    await p.send(gameTo(1, 1, w.target, 3));
    await kit.prisma.game.deleteMany({ where: { matchId: w.matchC } });
    const refused = await p.send(point(1, 1));
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatchObject({ code: 'POINT_SEQ_CONFLICT', state: { lastSeq: p.seq } });
    const repaired = await p.send([{ action: 'SET', gameNo: 1, score1: 0, score2: 0 }]);
    expect(repaired.status).toBe(200);
    expect(repaired.body.data.current).toEqual({ gameNo: 1, score1: 0, score2: 0 });
  });

  it('a desk correction to an earlier game keeps the score of the game in play', async () => {
    const p = phone(w.matchD);
    await p.send([...gameTo(1, 1, w.target, 3), ...point(2, 1, 4), ...point(2, 2, 2)]);
    expect(p.state!.current).toEqual({ gameNo: 2, score1: 4, score2: 2 });
    const before = p.seq;
    const saved = await desk(w.matchD, 'save-progress', { games: [{ score1: w.target, score2: 4 }] });
    expect(saved.status).toBe(200);
    expect(await p.sync()).toMatchObject({ lastSeq: before + 1, games: [{ number: 1, score1: w.target, score2: 4 }], current: { gameNo: 2, score1: 4, score2: 2 } });
    const stale = await p.sendItems(p.items(point(2, 1), before));
    expect(stale.status).toBe(409);
  });

  it('the database refuses a POINT without a side and a SET without a score', async () => {
    const insert = (kind: string, side: number | null, score1: number | null, score2: number | null, key: string) =>
      kit.prisma.$executeRaw`INSERT INTO "MatchPoint" ("id","matchId","seq","gameNo","kind","side","score1","score2","clientKey") VALUES (${key}, ${w.matchC}, 900, 1, ${kind}::"MatchPointKind", ${side}, ${score1}, ${score2}, ${key})`;
    await expect(insert('POINT', null, null, null, 'shape-1')).rejects.toThrow();
    await expect(insert('SET', null, null, 3, 'shape-2')).rejects.toThrow();
    await expect(insert('SET', null, 3, null, 'shape-3')).rejects.toThrow();
    await expect(insert('POINT', 3, null, null, 'shape-4')).rejects.toThrow();
    expect(await kit.prisma.matchPoint.count({ where: { matchId: w.matchC, seq: 900 } })).toBe(0);
  });

  it('GET live: an umpire sees only the matches it may write; the desk is not scoped', async () => {
    const read = (id: string, cookie: string) => kit.get(`${API}/matches/${id}/live`, cookie);
    expect((await read(w.tm.matchA, w.cookieA)).status).toBe(200);
    const other = await read(w.tm.matchA, w.cookieB);
    expect(other.status).toBe(403);
    expect(other.body.error.code).toBe('MATCH_NOT_ASSIGNED');
    expect((await read(w.tm.matchA, w.operatorCookie)).status).toBe(200);
  });

  it('409s from the points route carry the state: a match already official, and a GAME event', async () => {
    const confirmed = await desk(w.tm.matchB, 'confirm', { resultType: 'WALKOVER', winnerSide: 1, games: [] });
    expect(confirmed.status).toBe(200);
    const official = await phone(w.tm.matchB, w.operatorCookie).send(point(1, 1));
    expect(official.status).toBe(409);
    expect(official.body.error).toMatchObject({ code: 'MATCH_STATE_INVALID', state: { status: 'OFFICIAL', current: null } });
    await w.mode('GAME');
    try {
      const off = await phone(w.matchD).send(point(2, 1));
      expect(off.status).toBe(409);
      expect(off.body.error).toMatchObject({ code: 'LIVE_SCORING_OFF', state: { mode: 'GAME', canEnter: false } });
    } finally {
      await w.mode('POINT');
    }
  });

  it('the live state and the 409 state list the recent phone clientKeys, desk rows left out', async () => {
    const p = phone(w.matchD);
    const gameNo = (await p.sync()).current!.gameNo;
    const sent = p.items(point(gameNo, 2, 2));
    expect((await p.sendItems(sent)).status).toBe(200);
    const keys = sent.map((item) => item.clientKey);
    const live = await p.sync();
    expect(live.recentKeys.slice(-2)).toEqual(keys);
    expect(live.recentKeys.every((key) => !key.startsWith('desk:'))).toBe(true);
    const stale = await p.sendItems(p.items(point(gameNo, 1), p.seq - 1));
    expect(stale.status).toBe(409);
    expect(stale.body.error.state.recentKeys.slice(-2)).toEqual(keys);
  });
});
