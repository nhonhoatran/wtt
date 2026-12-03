import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit, type TestUser } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { straightWin } from './support/match-flow-helpers.js';
import { createUmpire, scheduledMatchOnTable, setTableUmpire, type TableMatches } from './support/officials-fixtures.js';
import { createSchedulingFixture, type SchedulingFixture } from './support/scheduling-fixtures.js';

describe('umpire writes only on own matches (real Postgres)', () => {
  let kit: AuthTestKit;
  let sf: SchedulingFixture;
  let tm: TableMatches;
  let umpA: TestUser;
  let umpB: TestUser;
  let cookieA: string;
  let cookieB: string;
  let operatorCookie: string;
  let matchC: string; // second match on table A
  let matchD: string; // third match on table A

  const row = (id: string) => kit.prisma.match.findUniqueOrThrow({ where: { id } });
  const post = (cookie: string, id: string, action: string, body: object) => kit.write('post', `${API}/matches/${id}/${action}`, cookie, body);
  const win = async (cookie: string, id: string, extra: object = {}) => {
    const m = await row(id);
    const format = (await kit.get(`${API}/matches/${id}`, cookie).expect(200)).body.data.format;
    return post(cookie, id, 'confirm', { expectedVersion: m.version, resultType: 'NORMAL', games: straightWin(format, 1), ...extra });
  };
  const resetMatches = async () => {
    const ids = [tm.matchA, tm.matchB, matchC, matchD];
    await kit.prisma.game.deleteMany({ where: { matchId: { in: ids } } });
    await kit.prisma.match.updateMany({
      where: { id: { in: ids } },
      data: {
        status: 'SCHEDULED', umpireUserId: null, officialById: null, officialAt: null, startedAt: null, resultType: null,
        winnerSide: null, games1: null, games2: null, amendedAt: null, amendedById: null, version: 0,
      },
    });
  };

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    operatorCookie = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
    sf = await createSchedulingFixture(kit, adminCookie);
    tm = await scheduledMatchOnTable(kit, sf);
    // Draws seed randomly, so matchB (the round-one sibling of matchA) may be any of singles[1..3]: C and D are the other two.
    [matchC, matchD] = sf.singles.filter((s) => s.id !== tm.matchA && s.id !== tm.matchB).map((s) => s.id) as [string, string];
    for (const id of [matchC, matchD]) await kit.prisma.match.update({ where: { id }, data: { sessionId: tm.sessionId, tableId: tm.tableA } });
    umpA = await createUmpire(kit, 'Ump A');
    umpB = await createUmpire(kit, 'Ump B');
    [cookieA, cookieB] = [await kit.signIn(umpA), await kit.signIn(umpB)];
    await setTableUmpire(kit, tm.sessionId, tm.tableA, umpA.id);
    await setTableUmpire(kit, tm.sessionId, tm.tableB, umpB.id);
  }, 120_000);

  afterEach(async () => {
    await resetMatches();
    await kit.prisma.eventSessionTable.updateMany({ where: { sessionId: tm.sessionId }, data: { umpireUserId: null } });
    await setTableUmpire(kit, tm.sessionId, tm.tableA, umpA.id);
    await setTableUmpire(kit, tm.sessionId, tm.tableB, umpB.id);
  });

  afterAll(async () => {
    await sf?.cleanup();
    await kit?.close();
  }, 60_000);

  it('runs an own match: start, un-start, save-progress with auto-start, confirm NORMAL; the umpire is frozen on the result', async () => {
    await post(cookieA, tm.matchA, 'start', { expectedVersion: 0 }).expect(200);
    expect((await row(tm.matchA)).status).toBe('LIVE');
    await post(cookieA, tm.matchA, 'un-start', { expectedVersion: 1 }).expect(200);
    const format = (await kit.get(`${API}/matches/${tm.matchA}`, cookieA).expect(200)).body.data.format;
    await post(cookieA, tm.matchA, 'save-progress', { expectedVersion: 2, games: straightWin(format, 1).slice(0, 1) }).expect(200);
    expect((await row(tm.matchA)).status).toBe('LIVE');
    await win(cookieA, tm.matchA).then((r) => expect(r.status).toBe(200));
    expect(await row(tm.matchA)).toMatchObject({ status: 'OFFICIAL', officialById: umpA.id, umpireUserId: umpA.id });
  });

  it('confirms a retirement on an own match that was played, and refuses a disguised walkover', async () => {
    const format = (await kit.get(`${API}/matches/${matchC}`, cookieA).expect(200)).body.data.format;
    const games = [{ score1: format.pointsPerGame, score2: 3 }, { score1: 2, score2: 2 }];
    const retire = async (body: object) => post(cookieA, matchC, 'confirm', { expectedVersion: (await row(matchC)).version, resultType: 'RETIRED', winnerSide: 1, ...body });

    const unstarted = await retire({ games });
    expect([unstarted.status, unstarted.body.error.code]).toEqual([422, 'RETIRED_NEEDS_PLAY']);
    const noGames = await retire({ games: [] });
    expect([noGames.status, noGames.body.error.code]).toEqual([422, 'RETIRED_NEEDS_PLAY']);
    await post(cookieA, matchC, 'start', { expectedVersion: 0 }).expect(200);
    const zero = await retire({ games: [{ score1: 0, score2: 0 }] });
    expect([zero.status, zero.body.error.code]).toEqual([422, 'RETIRED_NEEDS_PLAY']);
    expect((await row(matchC)).status).toBe('LIVE');

    const res = await retire({ games });
    expect(res.status).toBe(200);
    expect(await row(matchC)).toMatchObject({ resultType: 'RETIRED', officialById: umpA.id, umpireUserId: umpA.id });
  });

  it('refuses another umpire match and an unassigned match with MATCH_NOT_ASSIGNED and writes nothing', async () => {
    const other = await post(cookieA, tm.matchB, 'start', { expectedVersion: 0 }).expect(403);
    expect(other.body.error.code).toBe('MATCH_NOT_ASSIGNED');
    await setTableUmpire(kit, tm.sessionId, tm.tableB, null);
    const none = await win(cookieA, tm.matchB);
    expect([none.status, none.body.error.code]).toEqual([403, 'MATCH_NOT_ASSIGNED']);
    const save = await post(cookieA, tm.matchB, 'save-progress', { expectedVersion: 0, games: [{ score1: 11, score2: 3 }] });
    expect([save.status, save.body.error.code]).toEqual([403, 'MATCH_NOT_ASSIGNED']);
    expect(await row(tm.matchB)).toMatchObject({ status: 'SCHEDULED', version: 0 });
  });

  it('refuses the save after the match was reassigned mid-match', async () => {
    await post(cookieA, tm.matchA, 'start', { expectedVersion: 0 }).expect(200);
    await setTableUmpire(kit, tm.sessionId, tm.tableA, null);
    await setTableUmpire(kit, tm.sessionId, tm.tableB, null);
    await setTableUmpire(kit, tm.sessionId, tm.tableA, umpB.id);
    const res = await post(cookieA, tm.matchA, 'save-progress', { expectedVersion: 1, games: [{ score1: 11, score2: 3 }] });
    expect([res.status, res.body.error.code]).toEqual([403, 'MATCH_NOT_ASSIGNED']);
    expect((await row(tm.matchA)).version).toBe(1);
    await post(cookieB, tm.matchA, 'un-start', { expectedVersion: 1 }).expect(200);
  });

  it('lets a per-match umpire win over the table umpire both ways', async () => {
    await kit.prisma.match.update({ where: { id: tm.matchA }, data: { umpireUserId: umpB.id } });
    expect((await post(cookieA, tm.matchA, 'start', { expectedVersion: 0 })).body.error?.code).toBe('MATCH_NOT_ASSIGNED');
    await post(cookieB, tm.matchA, 'start', { expectedVersion: 0 }).expect(200);
    await kit.prisma.match.update({ where: { id: tm.matchB }, data: { umpireUserId: umpA.id } });
    await post(cookieA, tm.matchB, 'start', { expectedVersion: 0 }).expect(200);
    expect((await post(cookieB, tm.matchB, 'un-start', { expectedVersion: 1 })).body.error?.code).toBe('MATCH_NOT_ASSIGNED');
  });

  it('refuses walkover and disqualification by an umpire, amend, reopen and check-in', async () => {
    for (const resultType of ['WALKOVER', 'DISQUALIFIED']) {
      const res = await post(cookieA, matchD, 'confirm', { expectedVersion: 0, resultType, winnerSide: 1, games: [] });
      expect([res.status, res.body.error.code]).toEqual([403, 'RESULT_TYPE_NOT_ALLOWED']);
    }
    expect(await row(matchD)).toMatchObject({ status: 'SCHEDULED', version: 0 });
    await win(cookieA, matchD).then((r) => expect(r.status).toBe(200));
    const amend = await post(cookieA, matchD, 'amend-scores', { expectedVersion: 1, reason: 'typo', games: [] });
    expect([amend.status, amend.body.error.code]).toEqual([403, 'FORBIDDEN']);
    const reopen = await post(cookieA, matchD, 'reopen', { expectedVersion: 1, reason: 'oops' });
    expect(reopen.status).toBe(403);
    const checkIn = await kit.write('post', `${API}/events/${sf.fx.eventId}/players/${sf.sharedPlayer.id}/check-in`, cookieA, { present: true });
    expect([checkIn.status, checkIn.body.error.code]).toEqual([403, 'CHECK_IN_NOT_ALLOWED']);
  });

  it('keeps the frozen umpire when the table umpire changes after confirm', async () => {
    await win(cookieA, tm.matchA).then((r) => expect(r.status).toBe(200));
    await setTableUmpire(kit, tm.sessionId, tm.tableA, null);
    await setTableUmpire(kit, tm.sessionId, tm.tableB, null);
    await setTableUmpire(kit, tm.sessionId, tm.tableA, umpB.id);
    expect((await row(tm.matchA)).umpireUserId).toBe(umpA.id);
  });

  it('keeps the desk unscoped: the results operator writes any match', async () => {
    await post(operatorCookie, tm.matchA, 'start', { expectedVersion: 0 }).expect(200);
    await win(operatorCookie, tm.matchB).then((r) => expect(r.status).toBe(200));
    expect(await row(tm.matchB)).toMatchObject({ status: 'OFFICIAL', umpireUserId: umpB.id });
    const wo = await post(operatorCookie, matchD, 'confirm', { expectedVersion: 0, resultType: 'WALKOVER', winnerSide: 1, games: [] });
    expect(wo.status).toBe(200);
    // A desk walkover has no umpire to freeze.
    expect((await row(matchD)).umpireUserId).toBeNull();
  });
});
