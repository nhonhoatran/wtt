import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publicPlayerSlug, type PublicPlayerUpcoming } from '@kamito/shared';
import { AuthTestKit } from './support/auth-test-kit.js';
import { MatchApi } from './support/match-flow-helpers.js';
import { cleanupPublicWorld, publicGet, setupPublicWorld, sortedPaths, MATCH_CARD_KEYS, MATCH_SOURCE_KEYS, MATCH_TABLE_KEYS, type PublicWorld } from './support/public-api-kit.js';

describe('public player upcoming matches (real Postgres)', () => {
  let kit: AuthTestKit;
  let world: PublicWorld;
  let api: MatchApi;
  /** The one unplayed round-1 match of the WS draw and the two players on it. */
  let match: { id: string; matchNo: number; side1Entry: { id: string; competitor: { playerId: string | null } }; side2Entry: { id: string; competitor: { playerId: string | null } } };
  let playerA: string;
  let playerB: string;
  const upcoming = async (slug: string) => (await publicGet(kit, world.secret, `players/${slug}/upcoming`).expect(200)).body.data as PublicPlayerUpcoming | null;
  const numbers = async (playerId: string) => ((await upcoming(publicPlayerSlug(playerId)))?.items ?? []).map((item) => item.matchNo);

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    api = new MatchApi(kit, await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' })));
    world = await setupPublicWorld(kit, admin);
    const found = await kit.prisma.match.findFirstOrThrow({
      where: { drawId: world.wsDrawId, status: 'SCHEDULED', resultType: null, side1EntryId: { not: null }, side2EntryId: { not: null } },
      include: { side1Entry: { include: { competitor: true } }, side2Entry: { include: { competitor: true } } },
    });
    match = found as unknown as typeof match;
    playerA = match.side1Entry.competitor.playerId!;
    playerB = match.side2Entry.competitor.playerId!;
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      const ids = (await kit.prisma.match.findMany({ where: { eventId: world?.fx.eventId }, select: { id: true } })).map((m) => m.id);
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: ids } } });
      await cleanupPublicWorld(kit, world);
    } finally { await kit.close(); }
  }, 60_000);

  it('lists a scheduled match for both of its players through the public card whitelist only', async () => {
    const data = (await upcoming(publicPlayerSlug(playerA)))!;
    expect(data.items.map((item) => item.matchNo)).toEqual([match.matchNo]);
    expect(data.items[0]).toMatchObject({ status: 'SCHEDULED', officialAt: null, event: { slug: world.slug } });
    const allowed = new Set([...MATCH_CARD_KEYS, ...MATCH_TABLE_KEYS, ...MATCH_SOURCE_KEYS, 'items', 'items[].event', 'items[].event.slug', 'items[].event.name', 'items[].event.nameEn', 'items[].event.timezone', 'items[].officialAt'].map((key) => key.replace(/^(?!items)/, 'items[].')));
    for (const path of sortedPaths(data)) expect(allowed.has(path), path).toBe(true);
    expect(await numbers(playerB)).toEqual([match.matchNo]);
  });

  it('shows nothing from a draft draw, and nothing once the event is unpublished', async () => {
    expect(await numbers(world.playerIds[13]!)).toEqual([]);
    await kit.prisma.event.update({ where: { id: world.fx.eventId }, data: { publishStatus: 'DRAFT' } });
    try { expect(await numbers(playerA)).toEqual([]); }
    finally { await kit.prisma.event.update({ where: { id: world.fx.eventId }, data: { publishStatus: 'PUBLISHED' } }); }
    expect(await numbers(playerA)).toEqual([match.matchNo]);
  });

  it('returns null for private, inactive and unknown players', async () => {
    await kit.prisma.player.update({ where: { id: playerA }, data: { isPublicProfile: false } });
    try { expect(await upcoming(publicPlayerSlug(playerA))).toBeNull(); }
    finally { await kit.prisma.player.update({ where: { id: playerA }, data: { isPublicProfile: true } }); }
    await kit.prisma.player.update({ where: { id: playerA }, data: { isActive: false } });
    try { expect(await upcoming(publicPlayerSlug(playerA))).toBeNull(); }
    finally { await kit.prisma.player.update({ where: { id: playerA }, data: { isActive: true } }); }
    expect(await upcoming(`missing-${world.tag}`)).toBeNull();
  });

  it('drops never-played matches of an event that ended before yesterday, but keeps a LIVE one', async () => {
    const event = await kit.prisma.event.findUniqueOrThrow({ where: { id: world.fx.eventId }, select: { startDate: true, endDate: true } });
    await kit.prisma.event.update({ where: { id: world.fx.eventId }, data: { startDate: new Date('2020-01-01'), endDate: new Date('2020-01-02') } });
    try {
      expect(await numbers(playerA)).toEqual([]);
      await kit.prisma.match.update({ where: { id: match.id }, data: { status: 'LIVE' } });
      expect(await numbers(playerA)).toEqual([match.matchNo]);
    } finally {
      await kit.prisma.match.update({ where: { id: match.id }, data: { status: 'SCHEDULED' } });
      await kit.prisma.event.update({ where: { id: world.fx.eventId }, data: event });
    }
    expect(await numbers(playerA)).toEqual([match.matchNo]);
  });

  it('hides the match of a player whose entry is withdrawn, but not the opponent', async () => {
    await kit.prisma.entry.update({ where: { id: match.side1Entry.id }, data: { status: 'WITHDRAWN' } });
    try {
      expect(await numbers(playerA)).toEqual([]);
      expect(await numbers(playerB)).toEqual([match.matchNo]);
    } finally { await kit.prisma.entry.update({ where: { id: match.side1Entry.id }, data: { status: 'CONFIRMED' } }); }
  });

  it('shows the match to both members of a doubles pair', async () => {
    const [a, b] = [world.playerIds[14]!, world.playerIds[15]!].sort() as [string, string];
    const pair = await kit.prisma.pair.create({ data: { playerAId: a, playerBId: b } });
    const competitor = await kit.prisma.competitor.create({ data: { type: 'PAIR', pairId: pair.id, displayName: `Pair ${world.tag}` } });
    await kit.prisma.entry.update({ where: { id: match.side1Entry.id }, data: { competitorId: competitor.id } });
    try {
      expect(await numbers(a)).toEqual([match.matchNo]);
      expect(await numbers(b)).toEqual([match.matchNo]);
    } finally {
      await kit.prisma.entry.update({ where: { id: match.side1Entry.id }, data: { competitorId: (await kit.prisma.competitor.findFirstOrThrow({ where: { playerId: playerA } })).id } });
      await kit.prisma.competitor.delete({ where: { id: competitor.id } });
      await kit.prisma.pair.delete({ where: { id: pair.id } });
    }
  });

  it('caps the list at 3, LIVE first, then by scheduled time; voided matches never count', async () => {
    const group = await kit.prisma.match.findMany({ where: { groupId: world.groupId }, orderBy: { matchNo: 'asc' } });
    const before = group.map((m) => ({ id: m.id, status: m.status, isVoided: m.isVoided, scheduledAt: m.scheduledAt, side1EntryId: m.side1EntryId }));
    const wsOther = match.id;
    const targets = [...group.map((m) => m.id), wsOther];
    const entry = match.side1Entry.id;
    const original = await kit.prisma.match.findUniqueOrThrow({ where: { id: wsOther }, select: { status: true, side1EntryId: true } });
    try {
      await kit.prisma.match.updateMany({ where: { id: { in: targets } }, data: { status: 'SCHEDULED', isVoided: false, side1EntryId: entry } });
      await kit.prisma.match.update({ where: { id: group[0]!.id }, data: { scheduledAt: new Date('2099-01-01T08:00:00Z') } });
      await kit.prisma.match.update({ where: { id: group[1]!.id }, data: { scheduledAt: new Date('2099-01-01T07:00:00Z') } });
      await kit.prisma.match.update({ where: { id: group[2]!.id }, data: { status: 'LIVE' } });
      const items = (await upcoming(publicPlayerSlug(playerA)))!.items;
      expect(items).toHaveLength(3);
      expect(items.map((item) => item.matchNo)).toEqual([group[2]!.matchNo, group[1]!.matchNo, group[0]!.matchNo]);
      expect(items[0]!.status).toBe('LIVE');
      await kit.prisma.match.update({ where: { id: group[0]!.id }, data: { isVoided: true } });
      expect((await upcoming(publicPlayerSlug(playerA)))!.items.map((item) => item.matchNo)).not.toContain(group[0]!.matchNo);
    } finally {
      for (const m of before) await kit.prisma.match.update({ where: { id: m.id }, data: { status: m.status, isVoided: m.isVoided, side1EntryId: m.side1EntryId, scheduledAt: m.scheduledAt } });
      await kit.prisma.match.update({ where: { id: wsOther }, data: { status: original.status, side1EntryId: original.side1EntryId } });
    }
  });

  it('puts a started match first as LIVE and drops it once the result is confirmed', async () => {
    const detail = await api.detail(match.id);
    const started = await api.post(`/matches/${match.id}/start`, { expectedVersion: detail.version });
    expect(started.status).toBe(200);
    const live = (await upcoming(publicPlayerSlug(playerA)))!.items;
    expect(live.map((item) => [item.matchNo, item.status])).toEqual([[match.matchNo, 'LIVE']]);
    expect((await api.win(match.id, 1)).status).toBe(200);
    // The winner (side 1) moves on to the next round's match; the loser has nothing left and the played match is gone.
    const next = await numbers(playerA);
    expect(next).toHaveLength(1);
    expect(next).not.toContain(match.matchNo);
    expect(await numbers(playerB)).toEqual([]);
  });
});
