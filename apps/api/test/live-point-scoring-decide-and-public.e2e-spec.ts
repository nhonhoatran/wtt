import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { gameTo, Phone, point } from './support/live-point-phone.js';
import { setupLiveWorld, type LiveWorld } from './support/live-point-world.js';
import { publicGet } from './support/public-api-kit.js';
import { publishTeamDraw } from './support/public-team-world.js';
import { scheduleOnTable, teamDrawWorld } from './support/team-tie-api.js';
import { cleanupTeamWorlds, type TeamWorld } from './support/team-fixtures.js';

describe('point-by-point live scoring: decide, scope, races, public (real Postgres)', () => {
  let kit: AuthTestKit;
  let w: LiveWorld;
  let sf: LiveWorld['sf'];
  let tm: LiveWorld['tm'];
  let adminCookie: string;
  let cookieA: string;
  let cookieB: string;
  let operatorCookie: string;
  let matchC: string;
  let matchD: string;
  let slug: string;
  let target: number;
  let need: number;
  let matchNoOf: Map<string, number>;
  const row = (id: string) => kit.prisma.match.findUniqueOrThrow({ where: { id } });
  const phone = (id: string, cookie = cookieA) => new Phone(kit, cookie, id);
  const worlds: TeamWorld[] = [];
  const venueIds: string[] = [];
  const live = (id: string) => publicGet(kit, process.env.SSR_INTERNAL_SECRET!, `events/${slug}/matches/${matchNoOf.get(id)}/live`);

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    w = await setupLiveWorld(kit, 'POINT');
    ({ sf, tm, adminCookie, cookieA, cookieB, operatorCookie, matchC, matchD, slug, target, need, matchNoOf } = w);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    await cleanupTeamWorlds(kit, worlds);
    await kit.prisma.venue.deleteMany({ where: { id: { in: venueIds } } });
    await sf?.cleanup();
    await kit?.close();
  }, 120_000);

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
    // no live score for a tie on the public side either
    const event = await kit.prisma.event.update({ where: { id: made.w.eventId }, data: { publishStatus: 'PUBLISHED' } });
    expect((await publicGet(kit, process.env.SSR_INTERNAL_SECRET!, `events/${event.slug}/matches/${tie.matchNo}/live`).expect(200)).body).toEqual({ data: null });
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
