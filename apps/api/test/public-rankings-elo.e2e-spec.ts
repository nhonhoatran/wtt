import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PublicRankingList } from '@kamito/shared';
import { publicPlayerRanks } from '../src/modules/public-players/public-player-ranks.query.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { publicGet } from './support/public-api-kit.js';
import { addEloEvent, addEloMatch, cleanupEloWorld, createEloWorld, type EloWorld } from './support/ranking-elo-fixtures.js';
import { addRules, loadRankingProcessors, type RankingProcessors } from './support/ranking-test-kit.js';

describe('public ranking pages with the ELO method (real Postgres)', () => {
  let kit: AuthTestKit;
  let worker: RankingProcessors;
  let secret: string;
  let e: EloWorld;
  let code: string;
  let slug: string;
  let eloSnapshot: string;
  const get = (path: string) => publicGet(kit, secret, path);
  const list = async () => (await get(`rankings/${code}`).expect(200)).body.data as PublicRankingList;
  const build = async (asOf: string) => {
    const result = await worker.buildSnapshot({ prisma: kit.prisma, enqueueRecompute: async () => {} }, { listId: e.w.listId, asOf });
    if (result.outcome !== 'built') throw new Error('snapshot not built');
    return result.snapshotId;
  };
  const publish = (id: string, at: string) => kit.prisma.rankingSnapshot.update({ where: { id }, data: { status: 'PUBLISHED', publishedAt: new Date(at) } });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    secret = process.env.SSR_INTERNAL_SECRET!;
    worker = await loadRankingProcessors();
    e = await createEloWorld(kit, 2);
    const [p0, p1] = e.playerIds as [string, string];
    const event = await kit.prisma.event.update({ where: { id: e.w.eventId }, data: { publishStatus: 'PUBLISHED' } });
    slug = event.slug;
    code = (await kit.prisma.rankingList.findUniqueOrThrow({ where: { id: e.w.listId } })).code;
    await kit.prisma.player.updateMany({ where: { id: { in: e.playerIds } }, data: { isPublicProfile: true } });
    await addEloMatch(kit, e.events[0]!, { p1: p0, p2: p1, winner: 1, games: [3, 0] });
    // A published PLACEMENT period first (one MANUAL row), then the list becomes ELO and publishes a later period.
    await kit.prisma.rankingPointsEarned.create({
      data: { rankingListId: e.w.listId, playerId: p0, source: 'MANUAL', points: 70, earnedAt: new Date('2099-05-02'), expiresAt: new Date('2100-05-02'), reason: 'elo public test' },
    });
    await publish(await build('2099-06-01'), '2099-06-02');
    await addRules(kit, e.w, [{ stageCode: 'W', points: 100 }]);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      await cleanupEloWorld(kit, e);
    } finally {
      await kit.close();
    }
  }, 60_000);

  it('labels a list that switched to ELO as PLACEMENT while its newest published period is PLACEMENT', async () => {
    await kit.prisma.rankingList.update({ where: { id: e.w.listId }, data: { method: 'ELO', eloK: 24, eloInitialRating: 1400 } });
    expect((await list()).list).toMatchObject({ method: 'PLACEMENT', elo: null });
    const overview = (await get('rankings').expect(200)).body.data.items.find((item: { list: { code: string } }) => item.list.code === code);
    expect(overview.list).toMatchObject({ method: 'PLACEMENT', elo: null });
    const [rank] = (await publicPlayerRanks(kit.prisma, [e.playerIds[0]!])).get(e.playerIds[0]!)!;
    expect(rank!.list).toMatchObject({ method: 'PLACEMENT', elo: null });
  });

  it('shows method and frozen parameters of the published ELO period, even after the list changes again', async () => {
    eloSnapshot = await build('2099-07-01');
    await publish(eloSnapshot, '2099-07-02');
    const data = await list();
    expect(data.list).toMatchObject({ method: 'ELO', elo: { k: 24, initialRating: 1400 } });
    expect(data.items.map((row) => [row.rank, row.points, row.resultsCounted])).toEqual([[1, 1412, 1], [2, 1388, 1]]);
    await kit.prisma.rankingList.update({ where: { id: e.w.listId }, data: { method: 'PLACEMENT', eloK: 50 } });
    expect((await list()).list).toMatchObject({ method: 'ELO', elo: { k: 24, initialRating: 1400 } });
    const [rank] = (await publicPlayerRanks(kit.prisma, [e.playerIds[0]!])).get(e.playerIds[0]!)!;
    expect(rank!.list).toMatchObject({ method: 'ELO', elo: { k: 24, initialRating: 1400 } });
    expect(rank).toMatchObject({ rank: 1, points: 1412 });
  });

  it('passes ELO breakdown rows (negative changes, matches and wins) through the public serializer and drops internal keys', async () => {
    const second = await addEloEvent(kit, e, { endDate: '2099-05-20' });
    await addEloMatch(kit, second, { p1: e.playerIds[0]!, p2: e.playerIds[1]!, winner: 2 });
    await kit.prisma.event.update({ where: { id: second.eventId }, data: { publishStatus: 'PUBLISHED' } });
    await kit.prisma.rankingList.update({ where: { id: e.w.listId }, data: { method: 'ELO', eloK: 24, eloInitialRating: 1400 } });
    const id = await build('2099-08-01');
    await publish(id, '2099-08-02');
    const loser = (await list()).items.find((row) => row.rank === 2)!;
    expect(loser.breakdown).toHaveLength(2);
    expect(loser.breakdown.every((b) => Object.keys(b).sort().join() === 'earnedAt,eventName,eventNameEn,eventSlug,eventTypeCode,expiresAt,matches,points,stageCode,wins')).toBe(true);
    expect(loser.breakdown.every((b) => b.matches === 1 && (b.wins === 0 || b.wins === 1))).toBe(true);
    expect(loser.breakdown.map((b) => b.points).some((p) => p < 0)).toBe(true);
    expect(JSON.stringify(loser)).not.toMatch(/elo:|ratingAfter|matchId/);
  });

  it('leaves ELO lists out of the event points table', async () => {
    expect((await get(`events/${slug}/ranking-points`).expect(200)).body.data.items).toEqual([]);
    await kit.prisma.rankingList.update({ where: { id: e.w.listId }, data: { method: 'PLACEMENT' } });
    expect((await get(`events/${slug}/ranking-points`).expect(200)).body.data.items).toHaveLength(1);
  });
});
