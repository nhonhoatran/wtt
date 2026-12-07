import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Match } from '@kamito/db';
import { AuthTestKit, type TestUser } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { gameTo, Phone, point } from './support/live-point-phone.js';
import { createUmpire, scheduledMatchOnTable, setTableUmpire, type TableMatches } from './support/officials-fixtures.js';
import { publicGet } from './support/public-api-kit.js';
import { createSchedulingFixture, type SchedulingFixture } from './support/scheduling-fixtures.js';
import { publishTeamDraw } from './support/public-team-world.js';
import { scheduleOnTable, teamDrawWorld } from './support/team-tie-api.js';
import { cleanupTeamWorlds, type TeamWorld } from './support/team-fixtures.js';

describe('point-by-point live scoring (real Postgres)', () => {
  let kit: AuthTestKit;
  let sf: SchedulingFixture;
  let tm: TableMatches;
  let umpA: TestUser;
  let adminCookie: string;
  let cookieA: string;
  let cookieB: string;
  let operatorCookie: string;
  let matchC: string;
  let matchD: string;
  let slug: string;
  let target: number; // points per game
  let need: number; // games to win
  const worlds: TeamWorld[] = [];
  const venueIds: string[] = [];

  const row = (id: string): Promise<Match> => kit.prisma.match.findUniqueOrThrow({ where: { id } });
  const audit = (entityId: string, action: string) => kit.prisma.auditLog.findMany({ where: { entityId, action } });
  const mode = (value: 'GAME' | 'POINT') => kit.prisma.event.update({ where: { id: sf.fx.eventId }, data: { liveScoringMode: value } });
  const phone = (id: string, cookie = cookieA) => new Phone(kit, cookie, id);
  const live = (id: string) => publicGet(kit, process.env.SSR_INTERNAL_SECRET!, `events/${slug}/matches/${matchNoOf.get(id)}/live`);
  const matchNoOf = new Map<string, number>();

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    operatorCookie = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
    sf = await createSchedulingFixture(kit, adminCookie);
    tm = await scheduledMatchOnTable(kit, sf);
    [matchC, matchD] = sf.singles.filter((s) => s.id !== tm.matchA && s.id !== tm.matchB).map((s) => s.id) as [string, string];
    for (const id of [matchC, matchD]) await kit.prisma.match.update({ where: { id }, data: { sessionId: tm.sessionId, tableId: tm.tableA } });
    for (const m of await kit.prisma.match.findMany({ where: { eventId: sf.fx.eventId }, select: { id: true, matchNo: true } })) matchNoOf.set(m.id, m.matchNo);
    umpA = await createUmpire(kit, 'Ump A');
    const umpB = await createUmpire(kit, 'Ump B');
    [cookieA, cookieB] = [await kit.signIn(umpA), await kit.signIn(umpB)];
    await setTableUmpire(kit, tm.sessionId, tm.tableA, umpA.id);
    await setTableUmpire(kit, tm.sessionId, tm.tableB, umpB.id);
    const event = await kit.prisma.event.update({ where: { id: sf.fx.eventId }, data: { publishStatus: 'PUBLISHED' } });
    slug = event.slug;
    const format = (await kit.get(`${API}/matches/${tm.matchA}`, cookieA).expect(200)).body.data.format;
    [target, need] = [format.pointsPerGame, Math.ceil(format.bestOf / 2)];
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    await cleanupTeamWorlds(kit, worlds);
    await kit.prisma.venue.deleteMany({ where: { id: { in: venueIds } } });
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

  it('points after the deciding game are refused; confirm through the existing route works on point-built games; then points are refused as state invalid', async () => {
    const p = phone(tm.matchB, cookieB);
    for (let g = 1; g <= need; g++) expect((await p.send(gameTo(g, 1, target, g))).status).toBe(200);
    expect(p.state).toMatchObject({ decided: true, current: null, games: expect.any(Array) });
    expect(p.state!.games).toHaveLength(need);
    const extra = await p.send(point(need + 1, 1));
    expect(extra.status).toBe(409);
    expect(extra.body.error.code).toBe('MATCH_ALREADY_DECIDED');
    const m = await row(tm.matchB);
    const confirmed = await kit.write('post', `${API}/matches/${tm.matchB}/confirm`, cookieB, { expectedVersion: m.version, resultType: 'NORMAL', games: p.state!.games.map(({ score1, score2 }) => ({ score1, score2 })) });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data).toMatchObject({ status: 'OFFICIAL', winnerSide: 1 });
    const after = await p.send(point(need + 1, 1));
    expect(after.status).toBe(409);
    expect(after.body.error.code).toBe('MATCH_STATE_INVALID');
  });

  it('an umpire of another table is refused; the desk is not scoped', async () => {
    const other = await phone(matchD, cookieB).send(point(2, 1));
    expect(other.status).toBe(403);
    expect(other.body.error.code).toBe('MATCH_NOT_ASSIGNED');
    const desk = phone(matchD, operatorCookie);
    await desk.sync();
    expect((await desk.send(point(desk.state!.current!.gameNo, 1))).status).toBe(200);
  });

  it('two phones with the same expectedSeq: exactly one wins; a racing replay of one batch writes it once', async () => {
    const [x, y] = [phone(matchC), phone(matchC)];
    await x.sync();
    await y.sync();
    const [first, second] = await Promise.all([x.send(point(1, 1)), y.send(point(1, 2))]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);
    const z = phone(matchC);
    await z.sync();
    const items = z.items(point(1, 1, 2));
    const before = await kit.prisma.matchPoint.count({ where: { matchId: matchC } });
    const runs = await Promise.all([z.sendItems(items), z.sendItems(items)]);
    expect(runs.map((r) => r.status)).toEqual([200, 200]);
    expect(await kit.prisma.matchPoint.count({ where: { matchId: matchC } })).toBe(before + 2);
  });

  it('the public live endpoint shows the game in play and never the device keys', async () => {
    const state = await phone(matchC).sync();
    const res = await live(matchC).expect(200);
    expect(res.body.data).toMatchObject({ matchNo: matchNoOf.get(matchC), status: 'LIVE', mode: 'POINT', current: state.current, seq: state.lastSeq });
    expect(Object.keys(res.body.data).sort()).toEqual(['current', 'games', 'games1', 'games2', 'matchNo', 'mode', 'seq', 'status', 'updatedAt']);
    expect(JSON.stringify(res.body)).not.toContain('clientKey');
    const official = await live(tm.matchB).expect(200);
    expect(official.body.data).toMatchObject({ status: 'OFFICIAL', current: null });
    expect((await live('00000000-0000-4000-8000-000000000000').expect(200)).body).toEqual({ data: null });
  });

  it('a team tie is refused for now', async () => {
    const made = await teamDrawWorld(kit, worlds, 'FIVE_SINGLES', 2, 3);
    await kit.prisma.event.update({ where: { id: made.w.eventId }, data: { liveScoringMode: 'POINT' } });
    const drawId = await publishTeamDraw(kit, adminCookie, made.w.subEventId, 'MAIN');
    const tie = await kit.prisma.match.findFirstOrThrow({ where: { drawId } });
    const table = await scheduleOnTable(kit, made.w, [tie.id]);
    venueIds.push(table.venueId);
    const res = await phone(tie.id, adminCookie).send(point(1, 1));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('LIVE_SCORING_UNSUPPORTED');
  });

  it('request shape: unknown match 404, empty or oversized or duplicate-key batches 422', async () => {
    const p = phone(matchC);
    const post = (id: string, body: object, cookie = cookieA) => kit.write('post', `${API}/matches/${id}/points`, cookie, body);
    expect((await post('00000000-0000-4000-8000-000000000000', { items: p.items(point(1, 1)) })).status).toBe(404);
    expect((await post(matchC, { items: [] })).status).toBe(422);
    expect((await post(matchC, { items: p.items(point(1, 1, 51)) })).status).toBe(422);
    const [one] = p.items(point(1, 1));
    expect((await post(matchC, { items: [one, one] })).status).toBe(422);
  });
});
