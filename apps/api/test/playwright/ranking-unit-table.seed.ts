import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { publicPlayerSlug } from '@kamito/shared';
import { AuthTestKit } from '../support/auth-test-kit.js';
import { createRankingWorld, type RankingWorld } from '../support/ranking-test-kit.js';

/** Shape read by apps/client/tests/e2e/rankings-unit-table.spec.ts and by the cleanup seed. */
export interface UnitTableWorldFile {
  worlds: RankingWorld[];
  unitIds: string[];
  enabled: { code: string; name: string; unitCount: number; firstUnitName: string; firstUnitCode: string; countedName: string; countedSlug: string; notCountedName: string };
  disabled: { code: string; name: string };
}

const UNITS = 30;
let kit: AuthTestKit;

beforeAll(async () => {
  kit = await AuthTestKit.start();
}, 60_000);
afterAll(async () => {
  await kit?.close();
});

it('seeds one list with a published unit table and one list with the table off', async () => {
  const target = process.env.E2E_UNIT_TABLE_FILE;
  if (!target) throw new Error('E2E_UNIT_TABLE_FILE is required');
  const { prisma } = kit;
  const on = await createRankingWorld(kit);
  const off = await createRankingWorld(kit);
  const tag = on.tag;
  const enabledName = `BXH đơn vị ${tag}`;
  await prisma.rankingList.update({ where: { id: on.listId }, data: { name: enabledName, nameEn: `Unit ranking ${tag}`, unitTableEnabled: true, unitAggregation: 'TOP_N', unitTopN: 1 } });
  await prisma.rankingList.update({ where: { id: off.listId }, data: { name: `BXH không đơn vị ${tag}` } });

  const player = (n: number, over: Record<string, unknown> = {}) => ({
    id: randomUUID(), code: `UT-${tag}-${n}`, slug: `ut-${tag}-${n}`, fullName: `Vận động viên đơn vị ${tag} ${n}`, normalizedName: `van dong vien don vi ${tag} ${n}`,
    gender: 'MALE' as const, countryCode: 'VIE', isPublicProfile: true, ...over,
  });
  const players = [player(0), player(1), player(2)];
  await prisma.player.createMany({ data: players });
  on.playerIds.push(...players.map((p) => p.id));

  const units = Array.from({ length: UNITS }, (_, n) => ({ id: randomUUID(), code: `UT${tag.toUpperCase()}${String(n).padStart(2, '0')}`, name: `Đơn vị thử ${tag} ${String(n + 1).padStart(2, '0')}`, kind: 'CLUB' as const }));
  await prisma.unit.createMany({ data: units });

  const publish = async (listId: string, build: (snapshotId: string) => Promise<unknown>) => {
    const snapshot = await prisma.rankingSnapshot.create({ data: { rankingListId: listId, asOfDate: new Date('2099-06-01') } });
    await build(snapshot.id);
    await prisma.rankingSnapshot.update({ where: { id: snapshot.id }, data: { status: 'PUBLISHED', publishedAt: new Date('2099-06-02') } });
  };
  await publish(on.listId, async (snapshotId) => {
    await prisma.rankingSnapshotRow.create({ data: { snapshotId, playerId: players[0]!.id, rank: 1, points: 300, resultsCounted: 1, breakdown: [] } });
    await prisma.rankingSnapshotUnitRow.createMany({
      data: units.map((u, n) => ({
        snapshotId, unitId: u.id, unitCode: u.code, unitName: u.name, unitKind: u.kind, rank: n + 1, points: 1000 - n, playersCounted: n === 0 ? 1 : 0,
        contributors: n === 0
          ? [{ playerId: players[0]!.id, points: 300, results: 2, counted: true }, { playerId: players[1]!.id, points: 120, results: 1, counted: false }]
          : [{ playerId: players[2]!.id, points: 10, results: 1, counted: true }],
      })),
    });
  });
  await publish(off.listId, async (snapshotId) => {
    await prisma.rankingSnapshotRow.create({ data: { snapshotId, playerId: players[2]!.id, rank: 1, points: 10, resultsCounted: 1, breakdown: [] } });
  });
  expect(publicPlayerSlug(players[0]!.id)).toBeTruthy();

  const file: UnitTableWorldFile = {
    worlds: [on, off],
    unitIds: units.map((u) => u.id),
    enabled: { code: `RL-${tag}`, name: enabledName, unitCount: UNITS, firstUnitName: units[0]!.name, firstUnitCode: units[0]!.code, countedName: players[0]!.fullName, countedSlug: publicPlayerSlug(players[0]!.id), notCountedName: players[1]!.fullName },
    disabled: { code: `RL-${off.tag}`, name: `BXH không đơn vị ${tag}` },
  };
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify(file, null, 2));
}, 120_000);
