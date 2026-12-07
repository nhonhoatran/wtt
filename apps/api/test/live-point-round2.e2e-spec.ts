import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { gameTo, Phone, point } from './support/live-point-phone.js';
import { setupLiveWorld, type LiveWorld } from './support/live-point-world.js';

describe('live point scoring: lock order, stale desk score, voided match, unreachable desk game (real Postgres)', () => {
  let kit: AuthTestKit;
  let w: LiveWorld;

  const row = (id: string) => kit.prisma.match.findUniqueOrThrow({ where: { id } });
  const phone = (id: string, cookie = w.cookieA) => new Phone(kit, cookie, id);
  const desk = async (id: string, action: string, body: object = {}) =>
    kit.write('post', `${API}/matches/${id}/${action}`, w.operatorCookie, { expectedVersion: (await row(id)).version, ...body });
  const patchEvent = (body: object) => kit.write('patch', `${API}/events/${w.sf.fx.eventId}`, w.adminCookie, body);
  const outcome = (res: { status: number; body: { error?: { code?: string } } }) => `${res.status} ${res.body.error?.code ?? ''}`.trim();

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    w = await setupLiveWorld(kit, 'POINT');
  }, 120_000);

  afterAll(async () => {
    await w?.sf.cleanup();
    await kit?.close();
  }, 120_000);

  it('points and desk saves racing event edits that lock sub-events never deadlock', async () => {
    const p = phone(w.tm.matchA);
    expect((await p.send(point(1, 1))).status).toBe(200);
    const zones = ['Asia/Ho_Chi_Minh', 'Asia/Bangkok'];
    for (let i = 0; i < 8; i++) {
      const [tap, save, edit] = await Promise.all([
        p.sendItems(p.items(point(1, 2))),
        desk(w.tm.matchA, 'save-progress', { games: [] }),
        patchEvent({ timezone: zones[i % 2] }),
      ]);
      expect([outcome(tap), outcome(save), outcome(edit)].every((o) => o === '200' || o === '409 POINT_SEQ_CONFLICT'), `${outcome(tap)} / ${outcome(save)} / ${outcome(edit)}`).toBe(true);
      await p.sync();
    }
  });

  it('a desk trim of the game it just replaced gives 0-0, not the score from before the desk took over', async () => {
    const p = phone(w.matchD);
    await p.send([...gameTo(1, 1, w.target, 3), ...point(2, 1, 6), ...point(2, 2, 4)]);
    expect(p.state!.current).toEqual({ gameNo: 2, score1: 6, score2: 4 });
    const g1 = { score1: w.target, score2: 3 };
    expect((await desk(w.matchD, 'save-progress', { games: [g1, { score1: w.target, score2: 5 }] })).status).toBe(200);
    expect((await desk(w.matchD, 'save-progress', { games: [g1] })).status).toBe(200);
    expect(await p.sync()).toMatchObject({ games: [{ number: 1 }], current: { gameNo: 2, score1: 0, score2: 0 } });
  });

  it('a voided LIVE match does not lock the event switch', async () => {
    expect((await phone(w.matchC).send(point(1, 1))).status).toBe(200);
    expect((await patchEvent({ liveScoringMode: 'GAME' })).status).toBe(409);
    await kit.prisma.match.updateMany({ where: { eventId: w.sf.fx.eventId, status: 'LIVE' }, data: { isVoided: true } });
    try {
      expect((await patchEvent({ liveScoringMode: 'GAME' })).status).toBe(200);
    } finally {
      await kit.prisma.match.updateMany({ where: { eventId: w.sf.fx.eventId }, data: { isVoided: false } });
      await w.mode('POINT');
    }
  });

  it('in POINT mode the desk cannot save a game in play that points could never finish; GAME mode is unchanged', async () => {
    const id = w.tm.matchB;
    const { drawId } = await row(id);
    const format = await kit.prisma.matchFormat.create({ data: { name: `winby1-${w.sf.fx.tag}`, bestOf: 5, pointsPerGame: 11, winBy: 1, estimatedMinutes: 20 } });
    await kit.prisma.draw.update({ where: { id: drawId }, data: { matchFormatId: format.id } });
    try {
      const stuck = await desk(id, 'save-progress', { games: [{ score1: 11, score2: 11 }] });
      expect(stuck.status).toBe(422);
      expect(stuck.body.error.issues[0].code).toBe('GAME_SCORE_UNREACHABLE');
      expect(await kit.prisma.game.count({ where: { matchId: id } })).toBe(0);
      expect((await desk(id, 'save-progress', { games: [{ score1: 10, score2: 10 }] })).status).toBe(200);
      expect((await desk(id, 'un-start')).status).toBe(200);
      await w.mode('GAME');
      expect((await desk(id, 'save-progress', { games: [{ score1: 11, score2: 11 }] })).status).toBe(200);
      expect((await desk(id, 'un-start')).status).toBe(200);
    } finally {
      await w.mode('POINT');
      await kit.prisma.draw.update({ where: { id: drawId }, data: { matchFormatId: null } });
      await kit.prisma.matchFormat.delete({ where: { id: format.id } });
    }
  });
});
