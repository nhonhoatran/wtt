import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { publicPlayerSlug } from '@kamito/shared';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { PUBLIC_PROFILE_WHERE } from '../../src/modules/public-scope/public-player-privacy.js';
import { AuthTestKit } from '../support/auth-test-kit.js';
import { DrawFixtureKit } from '../support/draw-fixtures.js';
import { API, createEventFixtures, type Fixtures } from '../support/entries-fixtures.js';
import { assertPublishingTestTarget } from '../support/publishing-test-safety.js';

/** What the k6 run needs to know about the seeded match day. Holds the admin cookie: it lives only under test-results/<run>/. */
export interface MatchdayLoadWorld {
  slug: string;
  fx: Fixtures;
  venueId: string;
  userId: string;
  cookie: string;
  origin: string;
  subEventCodes: string[];
  sessionCode: string;
  format: { bestOf: number; pointsPerGame: number };
  live: { id: string; matchNo: number; version: number }[];
  ready: { id: string; matchNo: number; version: number }[];
  matchNos: number[];
  /** Canonical public profile slugs (p-<uuid>) of the public fixture players, for the /players/{slug} k6 page (no 301 hop). */
  playerSlugs: string[];
  rateLimitOverridden: boolean;
  /** public.rateLimit.maxRequests before the run, restored by cleanup (null = no row existed). */
  previousRateLimit: { value: unknown } | null;
}

const target = process.env.E2E_LOAD_WORLD_FILE;
const TABLES = 6;
const LIVE_COUNT = 6;
const RATE_LIMIT_KEY = 'public.rateLimit.maxRequests';
const CODES = ['MS', 'WS', 'MD', 'WD'];
let kit: AuthTestKit;

beforeAll(async () => {
  assertPublishingTestTarget(process.env);
  kit = await AuthTestKit.start();
}, 60_000);

afterAll(async () => {
  await kit?.close();
});

const todayIn = (timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());

it('builds an ongoing event with published draws, one session on six tables, ~120 scheduled matches and six LIVE', async () => {
  if (!target) throw new Error('E2E_LOAD_WORLD_FILE is required');
  const user = await kit.createUser({ role: 'ADMIN' });
  const cookie = await kit.signIn(user);
  // The cookie must outlive this seed run; the cleanup seed deletes the user. kit.close() would otherwise delete it now.
  (kit as unknown as { userIds: string[] }).userIds.length = 0;
  // The world file is written after every stage, so a failure part-way leaves the ids the cleanup seed needs.
  const state: Partial<MatchdayLoadWorld> = { userId: user.id, cookie, origin: kit.origin, subEventCodes: CODES, rateLimitOverridden: false, previousRateLimit: null };
  const persist = async () => {
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, JSON.stringify(state, null, 2), { mode: 0o600 });
  };
  await persist();
  const fx = await createEventFixtures(kit, cookie, CODES);
  state.fx = fx;
  await persist();
  const players = new DrawFixtureKit(kit, cookie, fx);
  await players.addEntries(fx.subEvents.MS!, 0, 32);
  await players.addEntries(fx.subEvents.WS!, 32, 32);
  await persist();
  await kit.prisma.player.updateMany({ where: { id: { in: fx.playerIds } }, data: { isPublicProfile: true } });
  for (const code of ['MD', 'WD']) {
    for (let i = 0; i < 32; i++) {
      const [playerAId, playerBId] = [players.players[2 * i]!.id, players.players[2 * i + 1]!.id].sort() as [string, string];
      const pair = (await kit.prisma.pair.findFirst({ where: { playerAId, playerBId } })) ?? (await kit.prisma.pair.create({ data: { playerAId, playerBId } }));
      const competitor = (await kit.prisma.competitor.findFirst({ where: { pairId: pair.id } }))
        ?? (await kit.prisma.competitor.create({ data: { type: 'PAIR', pairId: pair.id, displayName: `Pair ${i} ${fx.tag}` } }));
      await kit.prisma.entry.create({ data: { subEventId: fx.subEvents[code]!, competitorId: competitor.id, stage: 'MAIN' } });
    }
  }
  const publicPlayers = await kit.prisma.player.findMany({ where: { id: { in: fx.playerIds }, ...PUBLIC_PROFILE_WHERE }, select: { id: true }, orderBy: { id: 'asc' } });
  const event = await kit.prisma.event.findUniqueOrThrow({ where: { id: fx.eventId } });
  const today = new Date(todayIn(event.timezone));
  await kit.prisma.event.update({ where: { id: fx.eventId }, data: { startDate: today, endDate: today } });
  for (const code of CODES) {
    const draw = (await kit.write('post', `${API}/sub-events/${fx.subEvents[code]}/draws`, cookie, { kind: 'MAIN' }).expect(201)).body.data as { id: string; version: number };
    await kit.write('post', `${API}/draws/${draw.id}/publish`, cookie, { expectedVersion: draw.version }).expect(200);
  }
  await kit.write('post', `${API}/events/${fx.eventId}/publish`, cookie).expect(200);

  const venue = await kit.prisma.venue.create({
    data: { name: `Load venue ${fx.tag}`, tables: { create: Array.from({ length: TABLES }, (_, order) => ({ code: `T${order + 1}`, order })) } },
    include: { tables: { orderBy: { order: 'asc' } } },
  });
  state.venueId = venue.id;
  await persist();
  await kit.prisma.event.update({ where: { id: fx.eventId }, data: { venueId: venue.id } });
  const startsAt = new Date(`${todayIn(event.timezone)}T01:00:00Z`);
  const session = await kit.prisma.eventSession.create({
    data: {
      eventId: fx.eventId, venueId: venue.id, code: 'S01', name: 'Load session', date: today, startTime: startsAt,
      tables: { create: venue.tables.map((table, order) => ({ tableId: table.id, order })) },
    },
  });
  const matches = await kit.prisma.match.findMany({ where: { eventId: fx.eventId, isVoided: false }, orderBy: { matchNo: 'asc' }, include: { round: { select: { number: true } } } });
  for (const [index, match] of matches.entries()) {
    await kit.prisma.match.update({ where: { id: match.id }, data: {
      sessionId: session.id, tableId: venue.tables[index % TABLES]!.id, orderInSession: index + 1,
      scheduledAt: new Date(startsAt.getTime() + Math.floor(index / TABLES) * 20 * 60_000),
    } });
  }
  const roundOne = matches.filter((m) => m.round.number === 1 && m.side1EntryId && m.side2EntryId);
  await kit.prisma.match.updateMany({ where: { id: { in: roundOne.slice(0, LIVE_COUNT).map((m) => m.id) } }, data: { status: 'LIVE', startedAt: new Date() } });
  const fresh = await kit.prisma.match.findMany({ where: { id: { in: roundOne.map((m) => m.id) } }, select: { id: true, matchNo: true, version: true, status: true }, orderBy: { matchNo: 'asc' } });
  const brief = ({ id, matchNo, version }: (typeof fresh)[number]) => ({ id, matchNo, version });
  const detail = (await kit.get(`${API}/matches/${fresh[0]!.id}`, cookie).expect(200)).body.data as { format: { bestOf: number; pointsPerGame: number } };
  const previous = await kit.prisma.appSetting.findUnique({ where: { key: RATE_LIMIT_KEY } });
  state.previousRateLimit = previous ? { value: previous.value } : null;
  state.rateLimitOverridden = true;
  await persist();
  const limit = await kit.write('put', `${API}/settings/${RATE_LIMIT_KEY}`, cookie, { value: 100_000 });
  expect(limit.status, 'rate limit override must apply in the _test DB').toBe(200);

  const world: MatchdayLoadWorld = {
    slug: event.slug, fx, venueId: venue.id, userId: user.id, cookie, origin: kit.origin, subEventCodes: CODES, sessionCode: session.code,
    format: { bestOf: detail.format.bestOf, pointsPerGame: detail.format.pointsPerGame },
    live: fresh.filter((m) => m.status === 'LIVE').map(brief), ready: fresh.filter((m) => m.status === 'SCHEDULED').map(brief),
    matchNos: matches.map((m) => m.matchNo), playerSlugs: publicPlayers.map((p) => publicPlayerSlug(p.id)), rateLimitOverridden: true, previousRateLimit: state.previousRateLimit ?? null,
  };
  Object.assign(state, world);
  await persist();
  expect(world.live).toHaveLength(LIVE_COUNT);
  expect(world.playerSlugs.length, 'fixture players must be public for the profile page').toBeGreaterThan(0);
  expect(matches.length).toBeGreaterThanOrEqual(120);
}, 300_000);
