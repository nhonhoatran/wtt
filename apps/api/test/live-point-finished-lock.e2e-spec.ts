import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { gameTo, Phone, point } from './support/live-point-phone.js';
import { setupLiveWorld, type LiveWorld } from './support/live-point-world.js';

const KEY = 'liveScoring.refuseTapsAfterFinish';

describe('live points after "Kết thúc trận": refused by default, accepted when the setting is off (real Postgres)', () => {
  let kit: AuthTestKit;
  let w: LiveWorld;

  const phone = (id: string) => new Phone(kit, w.cookieA, id);
  const finish = (id: string) => kit.write('post', `${API}/matches/${id}/finish`, w.cookieA, {});
  const unfinish = (id: string) => kit.write('delete', `${API}/matches/${id}/finish`, w.cookieA);
  const setLock = (on: boolean) => kit.prisma.appSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: on }, update: { value: on } });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    w = await setupLiveWorld(kit, 'POINT');
  }, 120_000);

  afterAll(async () => {
    await kit?.prisma.appSetting.deleteMany({ where: { key: KEY } });
    await w?.sf.cleanup();
    await kit?.close();
  }, 120_000);

  it('setting off: taps after finish are accepted, state carries finishedAt without a lock', async () => {
    await setLock(false);
    const p = phone(w.matchC);
    expect((await p.send(point(1, 1, 2))).status).toBe(200);
    await finish(w.matchC).expect(200);
    const live = await p.sync();
    expect(live.finishedAt).not.toBeNull();
    expect(live.lockedAfterFinish).toBeUndefined();
    const more = await p.send(point(1, 2));
    expect(more.status).toBe(200);
    expect(more.body.data.current).toEqual({ gameNo: 1, score1: 2, score2: 1 });
    await unfinish(w.matchC).expect(200);
  });

  it('no stored row = default on: POINT and SET get 409 MATCH_FINISHED with the state, UNDO works, unfinish reopens', async () => {
    await kit.prisma.appSetting.deleteMany({ where: { key: KEY } });
    const p = phone(w.matchD);
    expect((await p.send(point(1, 1, 3))).status).toBe(200);
    await finish(w.matchD).expect(200);
    const seq = p.seq;
    const refused = await p.send(point(1, 2));
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatchObject({ code: 'MATCH_FINISHED', state: { lockedAfterFinish: true, lastSeq: seq } });
    expect(refused.body.error.state.finishedAt).not.toBeNull();
    const set = await p.send([{ action: 'SET', gameNo: 1, score1: 5, score2: 5 }]);
    expect(set.status).toBe(409);
    expect(set.body.error.code).toBe('MATCH_FINISHED');
    const undo = await p.send([{ action: 'UNDO', gameNo: 1 }]);
    expect(undo.status).toBe(200);
    expect(undo.body.data.finishedAt).not.toBeNull();
    await unfinish(w.matchD).expect(200);
    const again = await p.send(point(1, 2));
    expect(again.status).toBe(200);
    expect(again.body.data.finishedAt).toBeNull();
  });

  it('the deciding tap after unfinish stamps finishedAt in the answer, and an undo of it answers null', async () => {
    const p = new Phone(kit, w.cookieB, w.tm.matchB);
    for (let g = 1; g < w.need; g++) expect((await p.send(gameTo(g, 1, w.target, 2))).status).toBe(200);
    const decide = await p.send(gameTo(w.need, 1, w.target, 2));
    expect(decide.status).toBe(200);
    expect(decide.body.data.decided).toBe(true);
    expect(decide.body.data.finishedAt).not.toBeNull();
    expect((await p.send(point(w.need + 1, 1))).body.error.code).toBe('MATCH_ALREADY_DECIDED');
    const undo = await p.send([{ action: 'UNDO', gameNo: w.need }]);
    expect(undo.status).toBe(200);
    expect(undo.body.data.decided).toBe(false);
    expect(undo.body.data.finishedAt).toBeNull();
  });

  it('setting on: a stamp left by the deciding game does not refuse a batch that starts with the UNDO of that game', async () => {
    await setLock(true);
    const p = phone(w.tm.matchA);
    for (let g = 1; g < w.need; g++) expect((await p.send(gameTo(g, 1, w.target, 2))).status).toBe(200);
    const decide = await p.send(gameTo(w.need, 1, w.target, 2));
    expect(decide.body.data.finishedAt).not.toBeNull();
    const batch = await p.send([{ action: 'UNDO', gameNo: w.need }, ...point(w.need, 2)]);
    expect(batch.status).toBe(200);
    expect(batch.body.data).toMatchObject({ decided: false, finishedAt: null });
  });
});
