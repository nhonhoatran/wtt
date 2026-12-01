import { publicPlayerSlug } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { MatchApi } from './support/match-flow-helpers.js';
import { openRevalidateQueue, removeOwn, tagsSince } from './support/revalidate-queue-probe.js';
import { createSchedulingFixture, SESSION_DATE, type SchedulingFixture } from './support/scheduling-fixtures.js';

describe('match-day tags are narrow: lifecycle keeps the event header warm, schedule moves reach players, new players only the list (real Postgres + Redis)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let api: MatchApi;
  let sf: SchedulingFixture;
  let slug: string;
  let sessionId: string;
  const created: string[] = [];
  const startedAt = Date.now();
  const queue = openRevalidateQueue();

  const mark = async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return Date.now();
  };
  const queued = (since: number) => tagsSince(queue, since, sf.fx.tag);
  const PERSON = { select: { id: true, slug: true } } as const;
  const SIDE = { select: { competitor: { select: { player: PERSON, pair: { select: { playerA: PERSON, playerB: PERSON } } } } } } as const;
  /** Both slug forms of every player (singles) or both partners (doubles) on the match. */
  const playerTags = async (matchId: string) => {
    const row = await kit.prisma.match.findUniqueOrThrow({ where: { id: matchId }, select: { side1Entry: SIDE, side2Entry: SIDE } });
    return [row.side1Entry, row.side2Entry].flatMap((side) => {
      const c = side!.competitor;
      const people = c.player ? [c.player] : [c.pair!.playerA, c.pair!.playerB];
      return people.flatMap((player) => [`player-${player.slug}`, `player-${publicPlayerSlug(player.id)}`]);
    });
  };

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    api = new MatchApi(kit, await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' })));
    sf = await createSchedulingFixture(kit, admin);
    slug = (await kit.prisma.event.findUniqueOrThrow({ where: { id: sf.fx.eventId }, select: { slug: true } })).slug;
    const session = await kit.write('post', `${API}/events/${sf.fx.eventId}/sessions`, admin, { date: SESSION_DATE, code: 'S01', startTime: '08:00', tableIds: sf.tableIds }).expect(201);
    sessionId = session.body.data.id;
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    if (sf) await removeOwn(queue, startedAt, sf.fx.tag);
    await queue.close();
    await sf?.cleanup();
    if (created.length) {
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: created } } });
      await kit.prisma.competitor.deleteMany({ where: { playerId: { in: created } } });
      await kit.prisma.player.deleteMany({ where: { id: { in: created } } });
    }
    await kit.close();
  }, 60_000);

  it('start and save-progress queue the strip, the match pages and the players but not the event header', async () => {
    const match = sf.singles[0]!;
    const since = await mark();
    const started = await api.post(`/matches/${match.id}/start`, { expectedVersion: (await api.detail(match.id)).version });
    expect(started.status).toBe(200);
    const afterStart = await queued(since);
    for (const tag of ['results-strip', `schedule-${slug}`, `draw-${slug}-MS`, `match-${slug}-${match.matchNo}`, ...(await playerTags(match.id))]) {
      expect(afterStart.has(tag), `start must queue ${tag}`).toBe(true);
    }
    expect(afterStart.has(`event-${slug}`), 'start must leave the event header warm').toBe(false);

    const between = await mark();
    const saved = await api.post(`/matches/${match.id}/save-progress`, { expectedVersion: (await api.detail(match.id)).version, games: [{ score1: 5, score2: 3 }] });
    expect(saved.status).toBe(200);
    const afterSave = await queued(between);
    for (const tag of afterStart) if (tag !== `event-${slug}`) expect(afterSave.has(tag), `save-progress must queue ${tag} like start`).toBe(true);
    expect(afterSave.has('results-strip')).toBe(true);
    expect(afterSave.has(`event-${slug}`)).toBe(false);
  });

  it('un-start queues the strip and the match pages but not the event header', async () => {
    const match = sf.singles[2]!;
    expect((await api.post(`/matches/${match.id}/start`, { expectedVersion: (await api.detail(match.id)).version })).status).toBe(200);
    const since = await mark();
    expect((await api.post(`/matches/${match.id}/un-start`, { expectedVersion: (await api.detail(match.id)).version })).status).toBe(200);
    const tags = await queued(since);
    for (const tag of ['results-strip', `schedule-${slug}`, `match-${slug}-${match.matchNo}`, ...(await playerTags(match.id))]) expect(tags.has(tag), `un-start must queue ${tag}`).toBe(true);
    expect(tags.has(`event-${slug}`)).toBe(false);
  });

  it('confirm still refreshes the event header, whose OFFICIAL counts change', async () => {
    const match = sf.singles[0]!;
    const since = await mark();
    expect((await api.win(match.id, 1)).status).toBe(200);
    expect((await queued(since)).has(`event-${slug}`)).toBe(true);
  });

  it('a schedule move queues the player pages of both sides', async () => {
    const match = sf.singles[1]!;
    const row = await kit.prisma.match.findUniqueOrThrow({ where: { id: match.id }, select: { scheduleVersion: true } });
    const since = await mark();
    await kit.write('patch', `${API}/matches/${match.id}/schedule`, admin, { sessionId, tableId: sf.tableIds[0], orderInSession: 1, expectedScheduleVersion: row.scheduleVersion }).expect(200);
    const tags = await queued(since);
    const expected = await playerTags(match.id);
    expect(expected).toHaveLength(4);
    for (const tag of [...expected, `schedule-${slug}`, `match-${slug}-${match.matchNo}`]) expect(tags.has(tag), `schedule move must queue ${tag}`).toBe(true);
  });

  it('a doubles schedule move queues the pages of all four partners', async () => {
    const match = sf.doubles[0]!;
    const row = await kit.prisma.match.findUniqueOrThrow({ where: { id: match.id }, select: { scheduleVersion: true } });
    const since = await mark();
    await kit.write('patch', `${API}/matches/${match.id}/schedule`, admin, { sessionId, tableId: sf.tableIds[1], orderInSession: 1, expectedScheduleVersion: row.scheduleVersion }).expect(200);
    const tags = await queued(since);
    const expected = await playerTags(match.id);
    expect(expected).toHaveLength(8);
    for (const tag of expected) expect(tags.has(tag), `doubles move must queue ${tag}`).toBe(true);
  });

  it('creating a player queues the players list but not the players catch-all', async () => {
    const since = await mark();
    const res = await kit.write('post', `${API}/players`, admin, { fullName: `Walk In ${sf.fx.tag}`, gender: 'MALE', birthYear: 2001 }).expect(201);
    created.push(res.body.data.id);
    const tags = await queued(since);
    expect(tags.has('players-list')).toBe(true);
    expect(tags.has(`player-${res.body.data.slug}`)).toBe(true);
    expect(tags.has('players')).toBe(false);
  });
});
