import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, it } from 'vitest';
import { publicPlayerSlug } from '@kamito/shared';
import { AuthTestKit } from '../support/auth-test-kit.js';
import { createRankingWorld, type RankingWorld } from '../support/ranking-test-kit.js';

/** Shape read by apps/client/tests/e2e/rankings-elo.spec.ts and by the cleanup seed. */
export interface EloWorldFile {
  worlds: RankingWorld[];
  elo: { code: string; name: string; topName: string; topSlug: string; secondName: string; eventName: string };
  placement: { code: string; name: string };
}

let kit: AuthTestKit;
beforeAll(async () => {
  kit = await AuthTestKit.start();
}, 60_000);
afterAll(async () => {
  await kit?.close();
});

it('seeds one published ELO period (with a negative change) and one published PLACEMENT period', async () => {
  const target = process.env.E2E_ELO_FILE;
  if (!target) throw new Error('E2E_ELO_FILE is required');
  const { prisma } = kit;
  const elo = await createRankingWorld(kit);
  const placement = await createRankingWorld(kit);
  const tag = elo.tag;
  const eloName = `BXH ELO ${tag}`;
  const placementName = `BXH vòng đạt ${tag}`;
  // A very small order puts the ELO list first on the home tabs and on the player's profile.
  await prisma.rankingList.update({ where: { id: elo.listId }, data: { name: eloName, nameEn: `Elo ranking ${tag}`, method: 'ELO', order: -1000 } });
  await prisma.rankingList.update({ where: { id: placement.listId }, data: { name: placementName, order: -999 } });
  const event = await prisma.event.update({ where: { id: elo.eventId }, data: { publishStatus: 'PUBLISHED' } });

  const player = (n: number) => ({
    id: randomUUID(), code: `EL-${tag}-${n}`, slug: `el-${tag}-${n}`, fullName: `Vận động viên ELO ${tag} ${n}`, normalizedName: `van dong vien elo ${tag} ${n}`,
    gender: 'MALE' as const, countryCode: 'VIE', isPublicProfile: true,
  });
  const players = [player(0), player(1)];
  await prisma.player.createMany({ data: players });
  elo.playerIds.push(...players.map((p) => p.id));

  const item = (points: number, ratingAfter: number, earnedAt: string, ledgerId: string) => ({
    ledgerId, eventId: event.id, eventSlug: event.slug, eventName: event.name, eventNameEn: null, eventTypeCode: `RE-${tag}`, stageCode: null,
    points, earnedAt, expiresAt: earnedAt, matches: 2, wins: points > 0 ? 2 : 0, ratingAfter,
  });
  const publish = async (listId: string, data: Record<string, unknown>, build: (snapshotId: string) => Promise<unknown>) => {
    const snapshot = await prisma.rankingSnapshot.create({ data: { rankingListId: listId, asOfDate: new Date('2099-06-01'), ...data } });
    await build(snapshot.id);
    await prisma.rankingSnapshot.update({ where: { id: snapshot.id }, data: { status: 'PUBLISHED', publishedAt: new Date('2099-06-02') } });
  };
  await publish(elo.listId, { method: 'ELO', eloK: 32, eloInitialRating: 1500 }, async (snapshotId) => {
    await prisma.rankingSnapshotRow.createMany({
      data: [
        { snapshotId, playerId: players[0]!.id, rank: 1, points: 1516, resultsCounted: 4, breakdown: [item(32, 1516, '2099-05-20', 'elo:a'), item(-16, 1484, '2099-05-10', 'elo:b')] },
        { snapshotId, playerId: players[1]!.id, rank: 2, points: 1484, resultsCounted: 2, breakdown: [item(-16, 1484, '2099-05-10', 'elo:b')] },
      ],
    });
  });
  await publish(placement.listId, {}, async (snapshotId) => {
    await prisma.rankingSnapshotRow.create({ data: { snapshotId, playerId: players[0]!.id, rank: 1, points: 100, resultsCounted: 1, breakdown: [] } });
  });

  const file: EloWorldFile = {
    worlds: [elo, placement],
    elo: { code: `RL-${tag}`, name: eloName, topName: players[0]!.fullName, topSlug: publicPlayerSlug(players[0]!.id), secondName: players[1]!.fullName, eventName: event.name },
    placement: { code: `RL-${placement.tag}`, name: placementName },
  };
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify(file, null, 2));
}, 120_000);
