import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { MatchApi, straightWin, type ScoreFormat } from './support/match-flow-helpers.js';
import { cleanupPublicWorld, MATCH_CARD_KEYS, MATCH_DETAIL_KEYS, MATCH_TABLE_KEYS, publicGet, type PublicWorld, setupPublicWorld, sortedPaths } from './support/public-api-kit.js';

type Card = { matchNo: number; status: string; games1: number | null; games2: number | null };
type Totals = { games1: number | null; games2: number | null };

const utcDay = (offsetDays: number) => {
  const day = new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
  return new Date(`${day}T00:00:00Z`);
};

describe('public live game totals (real Postgres)', () => {
  let kit: AuthTestKit;
  let world: PublicWorld;
  let secret: string;
  let api: MatchApi;
  let cookie: string;
  let venueId: string;
  let match: { id: string; matchNo: number };
  let format: ScoreFormat;
  let version: number;

  const get = (path: string) => publicGet(kit, secret, `events/${world.slug}/${path}`).expect(200).then((r) => r.body.data);
  const finished = (side: 1 | 2) => (side === 1 ? { score1: format.pointsPerGame, score2: 3 } : { score1: 3, score2: format.pointsPerGame });
  const inPlay = { score1: 2, score2: 1 };
  const save = async (games: object[]) => {
    const res = await api.post(`/matches/${match.id}/save-progress`, { expectedVersion: version, games });
    expect(res.status).toBe(200);
    version = res.body.data.version;
  };

  const detail = async (): Promise<Totals> => pick(await get(`matches/${match.matchNo}`));
  const pick = (c: Totals) => ({ games1: c.games1, games2: c.games2 });
  const fromList = async (): Promise<Totals> => pick(((await get('matches?state=live')).items as Card[]).find((m) => m.matchNo === match.matchNo)!);
  const fromStrip = async (): Promise<Totals> => {
    const items = (await publicGet(kit, secret, 'results/strip').expect(200).then((r) => r.body.data)).items as (Card & { event: { slug: string } })[];
    return pick(items.find((m) => m.event.slug === world.slug && m.matchNo === match.matchNo)!);
  };
  const fromBracket = async (): Promise<Totals> => {
    const sections = (await get('draws/WS')).sections as { rounds: { matches: Card[] }[] }[];
    return pick(sections.flatMap((s) => s.rounds.flatMap((r) => r.matches)).find((m) => m.matchNo === match.matchNo)!);
  };
  const fromSchedule = async (): Promise<Totals> => {
    const sessions = (await get('schedule')).sessions as { tables: { matches: Card[] }[] }[];
    return pick(sessions.flatMap((s) => s.tables.flatMap((t) => t.matches)).find((m) => m.matchNo === match.matchNo)!);
  };
  const expectEverywhere = async (expected: Totals) => {
    for (const read of [detail, fromList, fromStrip, fromBracket, fromSchedule]) expect(await read()).toEqual(expected);
  };

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    secret = process.env.SSR_INTERNAL_SECRET!;
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    api = new MatchApi(kit, cookie);
    world = await setupPublicWorld(kit, cookie);
    await kit.write('put', `${API}/settings/header.resultsStrip.enabled`, cookie, { value: true }).expect(200);
    await kit.write('put', `${API}/settings/header.resultsStrip.limit`, cookie, { value: 30 }).expect(200);
    await kit.prisma.event.update({ where: { id: world.fx.eventId }, data: { startDate: utcDay(-1), endDate: utcDay(1) } });
    const candidate = await kit.prisma.match.findFirstOrThrow({
      where: { eventId: world.fx.eventId, subEventId: world.fx.subEvents.WS, round: { number: 1 }, status: 'SCHEDULED', side1EntryId: { not: null }, side2EntryId: { not: null } },
    });
    match = { id: candidate.id, matchNo: candidate.matchNo };
    format = (await api.detail(match.id)).format;
    expect(format.bestOf).toBeGreaterThanOrEqual(3);

    const venue = await kit.prisma.venue.create({ data: { name: `Live ${world.tag}`, tables: { create: [{ code: 'L1', displayName: 'Live table' }] } }, include: { tables: true } });
    venueId = venue.id;
    const start = new Date(Date.now() + 3_600_000);
    const session = await kit.prisma.eventSession.create({ data: {
      eventId: world.fx.eventId, venueId, code: 'LIVE', date: utcDay(0), startTime: start, endTime: new Date(start.getTime() + 1_800_000),
      tables: { create: [{ tableId: venue.tables[0]!.id, order: 0 }] },
    } });
    await kit.prisma.match.update({ where: { id: match.id }, data: { sessionId: session.id, tableId: venue.tables[0]!.id, scheduledAt: start, orderInSession: 0 } });
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    for (const key of ['enabled', 'limit']) await kit.write('delete', `${API}/settings/header.resultsStrip.${key}`, cookie);
    await cleanupPublicWorld(kit, world);
    if (venueId) await kit.prisma.venue.delete({ where: { id: venueId } });
    await kit.close();
  }, 60_000);

  it('keeps a SCHEDULED match at null totals', async () => {
    expect(await detail()).toEqual({ games1: null, games2: null });
    expect(await fromBracket()).toEqual({ games1: null, games2: null });
  });

  it('shows 0/0 for a started match with no saved game', async () => {
    const started = await api.post(`/matches/${match.id}/start`, { expectedVersion: (await api.detail(match.id)).version });
    expect(started.status).toBe(200);
    version = started.body.data.version;
    await expectEverywhere({ games1: 0, games2: 0 });
  });

  it('counts only finished games: one finished plus one in play is 1/0 on every public view', async () => {
    await save([finished(1), inPlay]);
    await expectEverywhere({ games1: 1, games2: 0 });
  });

  it('counts two finished games for the same side as 2/0', async () => {
    await save([finished(1), finished(1)]);
    await expectEverywhere({ games1: 2, games2: 0 });
  });

  it('keeps the public match detail field list unchanged for a LIVE match', async () => {
    expect(sortedPaths(await get(`matches/${match.matchNo}`))).toEqual([...MATCH_CARD_KEYS, ...MATCH_TABLE_KEYS, ...MATCH_DETAIL_KEYS, 'session.code', 'session.name', 'session.nameEn'].sort());
  });

  it('serves the stored totals after confirm', async () => {
    const m = await api.detail(match.id);
    const res = await api.post(`/matches/${match.id}/confirm`, { expectedVersion: m.version, resultType: 'NORMAL', games: straightWin(m.format, 1) });
    expect(res.status).toBe(200);
    const stored = await kit.prisma.match.findUniqueOrThrow({ where: { id: match.id } });
    expect(stored.status).toBe('OFFICIAL');
    expect(await detail()).toEqual({ games1: stored.games1, games2: stored.games2 });
    expect(await fromBracket()).toEqual({ games1: stored.games1, games2: stored.games2 });
  });
});
