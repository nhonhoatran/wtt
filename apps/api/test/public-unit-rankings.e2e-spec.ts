import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publicPlayerSlug, SSR_SECRET_HEADER, type PublicRankingList, type PublicUnitRankingList } from '@kamito/shared';
import { AuthTestKit } from './support/auth-test-kit.js';
import { publicGet } from './support/public-api-kit.js';
import { cleanupRankingWorld, createRankingWorld, type RankingWorld } from './support/ranking-test-kit.js';

const BIG_UNITS = 60;
const BIG_CONTRIBUTORS = 20;
const WIRE_BUDGET_BYTES = 80 * 1024;

function readHttp(url: URL, headers: Record<string, string>) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; bytes: Buffer }>((resolve, reject) => {
    http.get(url, { headers }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => resolve({ status: response.statusCode!, headers: response.headers, bytes: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

const playerData = (tag: string, n: number, over: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  code: `PU-${tag}-${n}`,
  slug: `pu-${tag}-${n}`,
  fullName: `Vận động viên ${tag} ${n}`,
  fullNameEn: `Player ${tag} ${n}`,
  normalizedName: `van dong vien ${tag} ${n}`,
  gender: 'MALE' as const,
  countryCode: 'VIE',
  isPublicProfile: true,
  ...over,
});

describe('public unit rankings (real HTTP and Postgres)', () => {
  let kit: AuthTestKit;
  let secret: string;
  let address: AddressInfo;
  let small: RankingWorld;
  let big: RankingWorld;
  let off: RankingWorld;
  let inactive: RankingWorld;
  let players: ReturnType<typeof playerData>[];
  const unitIds: string[] = [];
  const worlds: RankingWorld[] = [];
  const codeOf = (w: RankingWorld) => `RL-${w.tag}`;
  const get = (path: string) => publicGet(kit, secret, path);
  const units = async (w: RankingWorld, query = '') => (await get(`rankings/${codeOf(w)}/units${query}`).expect(200)).body.data as PublicUnitRankingList;

  async function publishUnitRows(w: RankingWorld, rows: { unitId: string; rank: number; contributors: unknown }[]) {
    const snapshot = await kit.prisma.rankingSnapshot.create({ data: { rankingListId: w.listId, asOfDate: new Date('2099-06-01') } });
    await kit.prisma.rankingSnapshotUnitRow.createMany({
      data: rows.map((r) => ({ snapshotId: snapshot.id, unitId: r.unitId, unitCode: `C${r.rank}`, unitName: `Đơn vị ${r.rank}`, unitKind: 'CLUB' as const, rank: r.rank, points: 1000 - r.rank, playersCounted: 1, contributors: r.contributors as object })),
    });
    await kit.prisma.rankingSnapshot.update({ where: { id: snapshot.id }, data: { status: 'PUBLISHED', publishedAt: new Date('2099-06-02') } });
  }

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    secret = process.env.SSR_INTERNAL_SECRET!;
    [small, big, off, inactive] = [await createRankingWorld(kit), await createRankingWorld(kit), await createRankingWorld(kit), await createRankingWorld(kit)];
    worlds.push(small, big, off, inactive);
    const enable = { unitTableEnabled: true };
    await kit.prisma.rankingList.update({ where: { id: small.listId }, data: { ...enable, unitAggregation: 'TOP_N', unitTopN: 2 } });
    await kit.prisma.rankingList.update({ where: { id: big.listId }, data: enable });
    await kit.prisma.rankingList.update({ where: { id: inactive.listId }, data: { ...enable, isActive: false } });

    const tag = small.tag;
    players = Array.from({ length: 4 }, (_, n) => playerData(tag, n, n === 1 ? { isPublicProfile: false } : {}));
    await kit.prisma.player.createMany({ data: players });
    // A merged player keeps no profile link of its own.
    await kit.prisma.player.update({ where: { id: players[2]!.id }, data: { mergedIntoId: players[0]!.id } });
    small.playerIds.push(...players.map((p) => p.id));

    const small3 = await Promise.all([1, 2, 3].map((n) => kit.prisma.unit.create({ data: { code: `PU${tag.toUpperCase()}${n}`, name: `U ${n}`, kind: 'CLUB' } })));
    unitIds.push(...small3.map((u) => u.id));
    const contributors = [
      { playerId: players[0]!.id, points: 700, results: 2, counted: true },
      { playerId: players[1]!.id, points: 300, results: 1, counted: true },
      { playerId: players[2]!.id, points: 100, results: 1, counted: false },
      { playerId: randomUUID(), points: 50, results: 1, counted: false },
    ];
    await publishUnitRows(small, [
      { unitId: small3[0]!.id, rank: 1, contributors },
      { unitId: small3[1]!.id, rank: 2, contributors: [{ playerId: players[0]!.id, points: 10, results: 'x', counted: true, extra: 'secret' }, 'junk', null] },
      { unitId: small3[2]!.id, rank: 3, contributors: { not: 'an array' } },
    ]);

    // Big list: 60 units x 20 distinct contributors.
    const bigPlayers = Array.from({ length: BIG_UNITS * BIG_CONTRIBUTORS }, (_, n) => playerData(big.tag, n, { club: `Câu lạc bộ bóng bàn khu vực ${n % 7}` }));
    await kit.prisma.player.createMany({ data: bigPlayers });
    big.playerIds.push(...bigPlayers.map((p) => p.id));
    const bigUnits = Array.from({ length: BIG_UNITS }, (_, n) => ({ id: randomUUID(), code: `PB${big.tag.toUpperCase()}${n}`, name: `Câu lạc bộ ${n}`, kind: 'CLUB' as const }));
    await kit.prisma.unit.createMany({ data: bigUnits });
    unitIds.push(...bigUnits.map((u) => u.id));
    await publishUnitRows(big, bigUnits.map((u, n) => ({
      unitId: u.id,
      rank: n + 1,
      contributors: bigPlayers.slice(n * BIG_CONTRIBUTORS, (n + 1) * BIG_CONTRIBUTORS).map((p, i) => ({ playerId: p.id, points: 500 - i, results: 3, counted: true })),
    })));
    await kit.app.listen(0, '127.0.0.1');
    address = kit.app.getHttpServer().address() as AddressInfo;
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      await cleanupRankingWorld(kit, worlds);
      await kit.prisma.unit.deleteMany({ where: { id: { in: unitIds } } });
    } finally {
      await kit.close();
    }
  }, 90_000);

  it('answers not found (null data, like the player table) for a disabled, inactive or unknown list', async () => {
    for (const path of [`rankings/${codeOf(off)}/units`, `rankings/${codeOf(inactive)}/units`, 'rankings/NOPE-UNKNOWN/units']) {
      expect((await get(path).expect(200)).body.data).toBeNull();
    }
  });

  it('flags hasUnitTable on the list info and not on a disabled list', async () => {
    expect(((await get(`rankings/${codeOf(small)}`).expect(200)).body.data as PublicRankingList).list.hasUnitTable).toBe(true);
    expect(((await get(`rankings/${codeOf(off)}`).expect(200)).body.data as PublicRankingList).list.hasUnitTable).toBe(false);
  });

  it('returns the rule and an empty page before the first unit table is published', async () => {
    expect((await units(big, '?page=99')).items).toHaveLength(0);
    const fresh = await createRankingWorld(kit);
    worlds.push(fresh);
    await kit.prisma.rankingList.update({ where: { id: fresh.listId }, data: { unitTableEnabled: true } });
    expect(await units(fresh)).toMatchObject({ items: [], total: 0, asOfDate: null, aggregation: 'ALL', topN: null });
  });

  it('serves the rule, rows, paging and contributors with a whitelist of public player fields', async () => {
    const body = await units(small);
    expect(body).toMatchObject({ aggregation: 'TOP_N', topN: 2, total: 3, page: 1, asOfDate: '2099-06-01' });
    expect(body.items.map((i) => [i.rank, i.unit.code, i.unitKind])).toEqual([[1, 'C1', 'CLUB'], [2, 'C2', 'CLUB'], [3, 'C3', 'CLUB']]);
    expect(Object.keys(body.items[0]!).sort()).toEqual(['contributors', 'movement', 'playersCounted', 'points', 'previousRank', 'rank', 'unit', 'unitKind']);
    expect((await units(small, '?pageSize=1&page=2')).items.map((i) => i.rank)).toEqual([2]);
  });

  it('hides profile links of private and merged players and drops missing players', async () => {
    const [first] = (await units(small)).items;
    expect(first!.contributors.map((c) => [c.player.slug, c.counted, c.points])).toEqual([
      [publicPlayerSlug(players[0]!.id), true, 700],
      [null, true, 300],
      [null, false, 100],
    ]);
    const hidden = first!.contributors[1]!.player;
    expect(hidden.photo).toBeNull();
  });

  it('drops malformed frozen contributor JSON instead of spreading it', async () => {
    const body = await units(small);
    expect(body.items[1]!.contributors).toEqual([]);
    expect(body.items[2]!.contributors).toEqual([]);
    expect(JSON.stringify(body)).not.toContain('secret');
  });

  it('keeps 60 units x 20 contributors under the gzip budget', async () => {
    const url = new URL(`http://127.0.0.1:${address.port}/api/v1/public/rankings/${codeOf(big)}/units?pageSize=${BIG_UNITS}`);
    const headers = { [SSR_SECRET_HEADER]: secret };
    const gzip = await readHttp(url, { ...headers, 'accept-encoding': 'gzip' });
    expect(gzip.status).toBe(200);
    expect(gzip.headers['content-encoding']).toBe('gzip');
    const data = JSON.parse(gunzipSync(gzip.bytes).toString('utf8')) as { data: PublicUnitRankingList };
    expect(data.data.items).toHaveLength(BIG_UNITS);
    expect(data.data.items.every((i) => i.contributors.length === BIG_CONTRIBUTORS)).toBe(true);
    expect(gzip.bytes.length).toBeLessThanOrEqual(WIRE_BUDGET_BYTES);
  });
});
