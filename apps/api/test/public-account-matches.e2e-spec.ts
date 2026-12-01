import { PUBLIC_ACCOUNT_ROUTES, publicPlayerSlug, SSR_SECRET_HEADER, type PublicAccountMatches, type PublicClaimView } from '@kamito/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanupAccountLinks, createClaim } from './support/online-registration-fixtures.js';
import { cleanupPublicWorld, publicGet, setupPublicWorld, sortedPaths, MATCH_CARD_KEYS, MATCH_SOURCE_KEYS, MATCH_TABLE_KEYS, type PublicWorld } from './support/public-api-kit.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';

const R = PUBLIC_ACCOUNT_ROUTES;
const DAY = 86_400_000;
type Side = { competitor: { playerId: string | null } };
type Row = { id: string; matchNo: number; side1Entry: Side; side2Entry: Side };

describe('public account: my matches (real Postgres)', () => {
  let kit: PublicAccountKit;
  let world: PublicWorld;
  let visitor: Visitor;
  let stranger: Visitor;
  let sched: Row;
  let live: Row;
  let official: Row;
  const visitors: Visitor[] = [];
  const first = (row: Row) => row.side1Entry.competitor.playerId!;
  const matches = async (who: Visitor) => (await kit.get(R.matches, who.cookie).expect(200)).body.data as PublicAccountMatches;
  const numbers = async (who: Visitor) => (await matches(who)).items.map((item) => item.matchNo);
  const approve = (who: Visitor, playerId: string) => createClaim(kit.prisma, { publicUserId: who.id, playerId, status: 'APPROVED' });
  const SELECT = { id: true, matchNo: true, side1Entry: { select: { competitor: { select: { playerId: true } } } }, side2Entry: { select: { competitor: { select: { playerId: true } } } } };
  const find = (where: object, played = false) => kit.prisma.match.findFirstOrThrow({
    where: { ...(played ? {} : { resultType: null }), side1EntryId: { not: null }, side2EntryId: { not: null }, ...where },
    select: SELECT,
  }) as Promise<Row>;

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    world = await setupPublicWorld(kit.admin, await kit.adminCookie());
    [visitor, stranger] = [await kit.visitor('mm-a'), await kit.visitor('mm-b')];
    visitors.push(visitor, stranger);
    sched = await find({ drawId: world.wsDrawId, status: 'SCHEDULED' });
    official = await find({ drawId: world.wsDrawId, status: 'OFFICIAL' }, true);
    const ms = await kit.prisma.subEvent.findFirstOrThrow({ where: { eventId: world.fx.eventId, code: 'MS' }, select: { id: true } });
    live = await find({ subEventId: ms.id, status: 'SCHEDULED', NOT: { OR: [{ side1Entry: { status: 'WITHDRAWN' } }, { side2Entry: { status: 'WITHDRAWN' } }] } });
    await kit.prisma.match.update({ where: { id: official.id }, data: { officialAt: new Date() } });
    await kit.prisma.match.update({ where: { id: sched.id }, data: { scheduledAt: new Date(Date.now() + 3_600_000) } });
  }, 180_000);

  afterEach(async () => {
    await kit.prisma.playerClaim.deleteMany({ where: { publicUserId: { in: visitors.map((v) => v.id) } } });
  });

  afterAll(async () => {
    if (!kit) return;
    try {
      await cleanupAccountLinks(kit.prisma, { publicUserIds: visitors.map((v) => v.id) });
      const ids = (await kit.prisma.match.findMany({ where: { eventId: world?.fx.eventId }, select: { id: true } })).map((m) => m.id);
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: ids } } });
      await cleanupPublicWorld(kit.admin, world);
    } finally { await kit.close(); }
  }, 60_000);

  it('answers 401 without a session and 403 without the SSR secret', async () => {
    await kit.get(R.matches).expect(401);
    expect((await kit.get(R.matches, visitor.cookie).expect(200)).headers['cache-control']).toContain('no-store');
    await kit.get(R.matches, visitor.cookie).set(SSR_SECRET_HEADER, 'wrong-secret').expect(403);
  });

  it('lists the scheduled match of an approved player through the public card whitelist only', async () => {
    await approve(visitor, first(sched));
    const data = await matches(visitor);
    expect(data.items.map((i) => i.matchNo)).toEqual([sched.matchNo]);
    expect(data.items[0]).toMatchObject({ status: 'SCHEDULED', event: { slug: world.slug }, forPlayerIds: [first(sched)] });
    const card = [...MATCH_CARD_KEYS, ...MATCH_TABLE_KEYS, ...MATCH_SOURCE_KEYS].map((k) => `items[].${k}`);
    const allowed = new Set(['items', 'items[]', 'items[].event', 'items[].event.slug', 'items[].event.name', 'items[].event.nameEn', 'items[].event.timezone', 'items[].officialAt', 'items[].forPlayerIds', ...card]);
    for (const path of sortedPaths(data)) expect(allowed.has(path), path).toBe(true);
  });

  it('puts LIVE first, then scheduled, then a result from the last 7 days; older results drop', async () => {
    for (const row of [sched, live, official]) await approve(visitor, first(row));
    await kit.prisma.match.update({ where: { id: live.id }, data: { status: 'LIVE' } });
    try {
      expect((await matches(visitor)).items.map((i) => [i.matchNo, i.status])).toEqual([[live.matchNo, 'LIVE'], [sched.matchNo, 'SCHEDULED'], [official.matchNo, 'OFFICIAL']]);
      await kit.prisma.match.update({ where: { id: official.id }, data: { officialAt: new Date(Date.now() - 8 * DAY) } });
      expect(await numbers(visitor)).toEqual([live.matchNo, sched.matchNo]);
    } finally {
      await kit.prisma.match.update({ where: { id: live.id }, data: { status: 'SCHEDULED' } });
      await kit.prisma.match.update({ where: { id: official.id }, data: { officialAt: new Date() } });
    }
  });

  it('shows nothing for PENDING or REJECTED claims and nothing of another visitor', async () => {
    await createClaim(kit.prisma, { publicUserId: visitor.id, playerId: first(sched), status: 'PENDING' });
    await createClaim(kit.prisma, { publicUserId: visitor.id, playerId: first(live), status: 'REJECTED' });
    expect(await numbers(visitor)).toEqual([]);
    await kit.prisma.playerClaim.deleteMany({ where: { publicUserId: visitor.id } });
    await approve(visitor, first(sched));
    expect(await numbers(stranger)).toEqual([]);
    expect(await numbers(visitor)).toEqual([sched.matchNo]);
  });

  it('hides matches of an unpublished event, a finished event and a withdrawn entry', async () => {
    await approve(visitor, first(sched));
    const event = await kit.prisma.event.findUniqueOrThrow({ where: { id: world.fx.eventId }, select: { startDate: true, endDate: true } });
    await kit.prisma.event.update({ where: { id: world.fx.eventId }, data: { publishStatus: 'DRAFT' } });
    try { expect(await numbers(visitor)).toEqual([]); }
    finally { await kit.prisma.event.update({ where: { id: world.fx.eventId }, data: { publishStatus: 'PUBLISHED' } }); }
    await kit.prisma.event.update({ where: { id: world.fx.eventId }, data: { startDate: new Date('2020-01-01'), endDate: new Date('2020-01-02') } });
    try { expect(await numbers(visitor)).toEqual([]); }
    finally { await kit.prisma.event.update({ where: { id: world.fx.eventId }, data: event }); }
    const entry = await kit.prisma.match.findUniqueOrThrow({ where: { id: sched.id }, select: { side1EntryId: true } });
    await kit.prisma.entry.update({ where: { id: entry.side1EntryId! }, data: { status: 'WITHDRAWN' } });
    try { expect(await numbers(visitor)).toEqual([]); }
    finally { await kit.prisma.entry.update({ where: { id: entry.side1EntryId! }, data: { status: 'CONFIRMED' } }); }
    expect(await numbers(visitor)).toEqual([sched.matchNo]);
  });

  it('lists a private claimed player to the claimer only and links a profile only when it is public', async () => {
    const playerId = first(sched);
    await approve(visitor, playerId);
    const claimSlug = async () => ((await kit.get(R.claims, visitor.cookie).expect(200)).body.data as PublicClaimView[])[0]!.profileSlug;
    const slug = publicPlayerSlug(playerId);
    const legalSlug = (await kit.prisma.player.findUniqueOrThrow({ where: { id: playerId }, select: { slug: true } })).slug;
    expect(await claimSlug()).toBe(slug);
    // The stored slug is built from the legal name and must never reach a visitor page.
    expect(slug).not.toBe(legalSlug);
    expect(slug).toMatch(/^p-/);
    await kit.prisma.player.update({ where: { id: playerId }, data: { isPublicProfile: false } });
    try {
      expect(await numbers(visitor)).toEqual([sched.matchNo]);
      expect(await numbers(stranger)).toEqual([]);
      expect(await claimSlug()).toBeNull();
      const pub = await publicGet(kit.admin, world.secret, `players/${slug}/upcoming`).expect(200);
      expect(pub.body.data).toBeNull();
    } finally { await kit.prisma.player.update({ where: { id: playerId }, data: { isPublicProfile: true } }); }
  });

  it('sets profileSlug to null for a PENDING claim', async () => {
    await createClaim(kit.prisma, { publicUserId: visitor.id, playerId: first(sched), status: 'PENDING' });
    const claims = (await kit.get(R.claims, visitor.cookie).expect(200)).body.data as PublicClaimView[];
    expect(claims[0]!.profileSlug).toBeNull();
  });

  it('lists a match once with every claimed player on it, and finds a claimed doubles partner', async () => {
    const full = await kit.prisma.match.findUniqueOrThrow({ where: { id: sched.id }, select: { side1EntryId: true, side1Entry: { select: { competitorId: true } } } });
    const [a, b] = [world.playerIds[14]!, world.playerIds[15]!].sort() as [string, string];
    const pair = await kit.prisma.pair.create({ data: { playerAId: a, playerBId: b } });
    const competitor = await kit.prisma.competitor.create({ data: { type: 'PAIR', pairId: pair.id, displayName: `Pair ${world.tag}` } });
    await kit.prisma.entry.update({ where: { id: full.side1EntryId! }, data: { competitorId: competitor.id } });
    try {
      await approve(visitor, b);
      expect((await matches(visitor)).items.map((i) => [i.matchNo, i.forPlayerIds])).toEqual([[sched.matchNo, [b]]]);
      const opponent = sched.side2Entry.competitor.playerId!;
      await approve(visitor, a);
      await approve(visitor, opponent);
      const items = (await matches(visitor)).items;
      expect(items.map((i) => i.matchNo)).toEqual([sched.matchNo]);
      expect([...items[0]!.forPlayerIds].sort()).toEqual([a, b, opponent].sort());
    } finally {
      await kit.prisma.entry.update({ where: { id: full.side1EntryId! }, data: { competitorId: full.side1Entry!.competitorId } });
      await kit.prisma.competitor.delete({ where: { id: competitor.id } });
      await kit.prisma.pair.delete({ where: { id: pair.id } });
    }
  });

  it('caps open matches at 10 and recent results at 5', async () => {
    const base = await kit.prisma.match.findUniqueOrThrow({ where: { id: sched.id } });
    const copy = (i: number, data: object) => ({
      eventId: base.eventId, subEventId: base.subEventId, drawId: base.drawId, roundId: base.roundId, orderInRound: 1000 + i, matchNo: 1000 + i,
      side1EntryId: base.side1EntryId, side2EntryId: base.side2EntryId, ...data,
    });
    const open = Array.from({ length: 12 }, (_, i) => copy(i, { scheduledAt: new Date(Date.now() + (i + 2) * 3_600_000) }));
    const done = Array.from({ length: 7 }, (_, i) => copy(20 + i, {
      status: 'OFFICIAL' as const, resultType: 'NORMAL' as const, winnerSide: 1, games1: 3, games2: 0, officialAt: new Date(Date.now() - (i + 1) * 3_600_000),
    }));
    await kit.prisma.match.createMany({ data: [...open, ...done] });
    try {
      await approve(visitor, first(sched));
      const items = (await matches(visitor)).items;
      expect(items.filter((i) => i.status !== 'OFFICIAL')).toHaveLength(10);
      expect(items.filter((i) => i.status === 'OFFICIAL')).toHaveLength(5);
      // Open: the soonest ten; recent: newest first.
      expect(items.slice(0, 3).map((i) => i.matchNo)).toEqual([sched.matchNo, 1000, 1001]);
      expect(items.slice(10).map((i) => i.matchNo)).toEqual([1020, 1021, 1022, 1023, 1024]);
    } finally {
      await kit.prisma.match.deleteMany({ where: { eventId: base.eventId, matchNo: { gte: 1000 } } });
    }
  });
});
