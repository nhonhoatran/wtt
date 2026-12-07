import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { gameTo, Phone, point } from './support/live-point-phone.js';
import { stepUp } from './support/match-flow-helpers.js';
import { createUmpire, scheduledMatchOnTable, setTableUmpire, type TableMatches } from './support/officials-fixtures.js';
import { createSchedulingFixture, type SchedulingFixture } from './support/scheduling-fixtures.js';

describe('desk always wins over the point log (real Postgres)', () => {
  let kit: AuthTestKit;
  let sf: SchedulingFixture;
  let tm: TableMatches;
  let umpireCookie: string;
  let deskCookie: string;
  let adminCookie: string;
  let deskId: string;
  let matchC: string;
  let target: number;
  let need: number;

  const row = (id: string) => kit.prisma.match.findUniqueOrThrow({ where: { id } });
  const desk = async (id: string, action: string, body: object = {}) =>
    kit.write('post', `${API}/matches/${id}/${action}`, deskCookie, { expectedVersion: (await row(id)).version, ...body });
  const deskRows = (id: string) => kit.prisma.matchPoint.findMany({ where: { matchId: id, clientKey: { startsWith: 'desk:' } }, orderBy: { seq: 'asc' } });
  const mode = (value: 'GAME' | 'POINT') => kit.prisma.event.update({ where: { id: sf.fx.eventId }, data: { liveScoringMode: value } });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const admin = await kit.createUser({ role: 'ADMIN' });
    adminCookie = await kit.signIn(admin);
    await stepUp(kit, adminCookie, admin.password);
    const operator = await kit.createUser({ role: 'RESULTS_OPERATOR' });
    deskId = operator.id;
    deskCookie = await kit.signIn(operator);
    sf = await createSchedulingFixture(kit, adminCookie);
    tm = await scheduledMatchOnTable(kit, sf);
    matchC = sf.singles.find((s) => s.id !== tm.matchA && s.id !== tm.matchB)!.id;
    await kit.prisma.match.update({ where: { id: matchC }, data: { sessionId: tm.sessionId, tableId: tm.tableA } });
    const umpire = await createUmpire(kit, 'Ump desk spec');
    umpireCookie = await kit.signIn(umpire);
    await setTableUmpire(kit, tm.sessionId, tm.tableA, umpire.id);
    await mode('POINT');
    const format = (await kit.get(`${API}/matches/${tm.matchA}`, umpireCookie).expect(200)).body.data.format;
    [target, need] = [format.pointsPerGame, Math.ceil(format.bestOf / 2)];
  }, 120_000);

  afterAll(async () => {
    await sf?.cleanup();
    await kit?.close();
  }, 60_000);

  it('a desk save-progress mid-game writes a SET row; the phone with the old seq gets a 409 showing the desk score; undo cannot cross the desk row', async () => {
    const p = new Phone(kit, umpireCookie, tm.matchA);
    expect((await p.send([...point(1, 1, 3), ...point(1, 2, 2)])).status).toBe(200);
    const oldSeq = p.seq;
    const saved = await desk(tm.matchA, 'save-progress', { games: [{ score1: target, score2: 5 }, { score1: 3, score2: 2 }] });
    expect(saved.status).toBe(200);
    const [set] = await deskRows(tm.matchA);
    expect(set).toMatchObject({ kind: 'SET', gameNo: 2, score1: 3, score2: 2, createdById: deskId, seq: oldSeq + 1 });

    const stale = await p.sendItems(p.items(point(1, 1), oldSeq));
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({ code: 'POINT_SEQ_CONFLICT', state: { lastSeq: oldSeq + 1, current: { gameNo: 2, score1: 3, score2: 2 }, games: [{ number: 1, score1: target, score2: 5 }] } });

    const undo = await p.send([{ action: 'UNDO', gameNo: 2 }]);
    expect(undo.status).toBe(409);
    expect(undo.body.error.code).toBe('NOTHING_TO_UNDO');
    const next = await p.send(point(2, 2));
    expect(next.body.data.current).toEqual({ gameNo: 2, score1: 3, score2: 3 });
  });

  it('un-start puts the match back to game 1 at 0-0; the next stale send is a conflict and a fresh one starts the match again', async () => {
    const p = new Phone(kit, umpireCookie, matchC);
    await p.send(gameTo(1, 1, target, 2));
    await p.send(point(2, 2, 3));
    const before = p.seq;
    expect((await desk(matchC, 'un-start')).status).toBe(200);
    expect(await row(matchC)).toMatchObject({ status: 'SCHEDULED', startedAt: null });
    expect(await kit.prisma.game.count({ where: { matchId: matchC } })).toBe(0);
    const state = await p.sync();
    expect(state).toMatchObject({ status: 'SCHEDULED', games: [], current: { gameNo: 1, score1: 0, score2: 0 }, lastSeq: before + 1 });
    const stale = await p.sendItems(p.items(point(1, 1), before));
    expect(stale.status).toBe(409);
    expect(stale.body.error.state.current).toEqual({ gameNo: 1, score1: 0, score2: 0 });
    const fresh = await p.send(point(1, 1));
    expect(fresh.status).toBe(200);
    expect(fresh.body.data).toMatchObject({ status: 'LIVE', current: { gameNo: 1, score1: 1, score2: 0 } });
  });

  it('reopen of a point-scored match appends a SET; once the desk trims the games, points resume', async () => {
    // matchB is on table B (no umpire there): the desk runs the phone for this one
    const deskPhone = new Phone(kit, deskCookie, tm.matchB);
    for (let g = 1; g <= need; g++) expect((await deskPhone.send(gameTo(g, 1, target, g))).status).toBe(200);
    expect(deskPhone.state).toMatchObject({ decided: true, current: null });
    const games = deskPhone.state!.games.map(({ score1, score2 }) => ({ score1, score2 }));
    expect((await desk(tm.matchB, 'confirm', { resultType: 'NORMAL', games })).status).toBe(200);
    const rowsBefore = (await deskRows(tm.matchB)).length;

    const reopened = await kit.write('post', `${API}/matches/${tm.matchB}/reopen`, adminCookie, { expectedVersion: (await row(tm.matchB)).version, reason: 'score entered for the wrong match' });
    expect(reopened.status).toBe(200);
    expect(await deskRows(tm.matchB)).toHaveLength(rowsBefore + 1);
    expect(await row(tm.matchB)).toMatchObject({ status: 'LIVE' });
    expect(await deskPhone.sync()).toMatchObject({ status: 'LIVE', decided: true, current: null });

    const trimmed = await desk(tm.matchB, 'save-progress', { games: games.slice(0, need - 1) });
    expect(trimmed.status).toBe(200);
    const state = await deskPhone.sync();
    expect(state).toMatchObject({ decided: false, current: { gameNo: need, score1: 0, score2: 0 } });
    expect((await deskPhone.send(point(need, 2))).body.data.current).toEqual({ gameNo: need, score1: 0, score2: 1 });
  });

  it('a forced reopen that resets a later point-scored match appends a SET there too', async () => {
    const win = [target, 4];
    const straight = Array.from({ length: need }, () => ({ score1: win[0]!, score2: win[1]! }));
    for (const id of [tm.matchA, tm.matchB]) expect((await desk(id, 'confirm', { resultType: 'NORMAL', games: straight })).status).toBe(200);
    const semiId = (await row(tm.matchA)).nextMatchId!;
    const semi = new Phone(kit, deskCookie, semiId);
    for (let g = 1; g <= need; g++) expect((await semi.send(gameTo(g, 1, target, g))).status).toBe(200);
    expect((await desk(semiId, 'confirm', { resultType: 'NORMAL', games: semi.state!.games.map(({ score1, score2 }) => ({ score1, score2 })) })).status).toBe(200);
    const before = await kit.prisma.matchPoint.count({ where: { matchId: semiId } });

    const res = await kit.write('post', `${API}/matches/${tm.matchA}/reopen`, adminCookie, {
      expectedVersion: (await row(tm.matchA)).version,
      reason: 'forced reopen with a played semi-final',
      force: true,
      expectedBlockingIds: [semiId],
    });
    expect(res.status).toBe(200);
    expect(await row(semiId)).toMatchObject({ status: 'SCHEDULED' });
    expect(await kit.prisma.matchPoint.count({ where: { matchId: semiId } })).toBe(before + 1);
    expect(await semi.sync()).toMatchObject({ games: [], current: { gameNo: 1, score1: 0, score2: 0 } });
  });

  it('in a GAME event the desk hooks write nothing to the log', async () => {
    await mode('GAME');
    try {
      const m = sf.singles.find((s) => s.id !== tm.matchA && s.id !== tm.matchB && s.id !== matchC)!.id;
      expect((await desk(m, 'save-progress', { games: [{ score1: target, score2: 4 }] })).status).toBe(200);
      expect((await desk(m, 'un-start')).status).toBe(200);
      expect(await kit.prisma.matchPoint.count({ where: { matchId: m } })).toBe(0);
    } finally {
      await mode('POINT');
    }
  });
});
