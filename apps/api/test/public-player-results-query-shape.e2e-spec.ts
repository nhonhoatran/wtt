import { writeFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { publicPlayerSlug, tournamentSettings, type PublicPlayerProfile, type PublicPlayerResults } from '@kamito/shared';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { AppSettingsService } from '../src/modules/settings/app-settings.service.js';
import { publicPlayerEntryIds, publicPlayerOutcomeByEntriesWhere, publicPlayerOutcomeWhere, publicPlayerResultsByEntriesWhere, publicPlayerResultsWhere } from '../src/modules/public-players/public-player-results-where.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { publicGet } from './support/public-api-kit.js';
import { cleanupResultsShapeWorld, createResultsShapeWorld, type ResultsShapeWorld } from './support/player-results-shape-fixture.js';
import { explainSummary, NEW_SHAPE_SIDE_SQL, NEW_SHAPE_SQL, OLD_SHAPE_SQL } from './support/player-results-explain.js';

const PAGE_SIZE = 2;
const ORDER = [{ officialAt: { sort: 'desc', nulls: 'last' } }, { eventId: 'asc' }, { matchNo: 'desc' }] as const;

describe('player results: entry-id query shape equals the relation-filter shape (real Postgres)', () => {
  let kit: AuthTestKit;
  let w: ResultsShapeWorld;
  let secret: string;
  let sizeSpy: ReturnType<typeof vi.spyOn>;
  let entryIds: string[];
  const slug = () => publicPlayerSlug(w.pivotId);
  const get = (path: string) => publicGet(kit, secret, path);

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    secret = process.env.SSR_INTERNAL_SECRET!;
    w = await createResultsShapeWorld(kit, await kit.signIn(await kit.createUser({ role: 'ADMIN' })));
    entryIds = await publicPlayerEntryIds(kit.prisma, w.pivotId);
    const settings = kit.app.get(AppSettingsService);
    const original = settings.get.bind(settings);
    sizeSpy = vi.spyOn(settings, 'get').mockImplementation((def) => def.key === tournamentSettings.publicListPageSize.key ? Promise.resolve(PAGE_SIZE) : original(def));
  }, 240_000);

  afterAll(async () => {
    sizeSpy?.mockRestore();
    if (!kit) return;
    try { await cleanupResultsShapeWorld(kit, w); } finally { await kit.close(); }
  }, 90_000);

  it('resolves the pivot player under singles, pair A and pair B entries', async () => {
    const competitors = await kit.prisma.entry.findMany({ where: { id: { in: entryIds } }, select: { competitor: { select: { playerId: true, pair: { select: { playerAId: true, playerBId: true } } } } } });
    expect(competitors.some((e) => e.competitor.playerId === w.pivotId)).toBe(true);
    expect(competitors.some((e) => e.competitor.pair?.playerAId === w.pivotId)).toBe(true);
    expect(competitors.some((e) => e.competitor.pair?.playerBId === w.pivotId)).toBe(true);
  });

  it('returns the same ordered ids, total, wins and losses for every page', async () => {
    const oldWhere = publicPlayerResultsWhere(w.pivotId);
    const newWhere = publicPlayerResultsByEntriesWhere(entryIds);
    const total = await kit.prisma.match.count({ where: oldWhere });
    expect(total).toBeGreaterThanOrEqual(5);
    expect(await kit.prisma.match.count({ where: newWhere })).toBe(total);
    for (let page = 1; page <= Math.ceil(total / PAGE_SIZE) + 1; page++) {
      const window = { skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, orderBy: [...ORDER], select: { id: true } };
      const [before, after] = await Promise.all([kit.prisma.match.findMany({ where: oldWhere, ...window }), kit.prisma.match.findMany({ where: newWhere, ...window })]);
      expect(after.map((m) => m.id), `page ${page}`).toEqual(before.map((m) => m.id));
    }
    for (const outcome of ['win', 'loss'] as const) {
      expect(await kit.prisma.match.count({ where: publicPlayerOutcomeByEntriesWhere(entryIds, outcome) }), outcome).toBe(await kit.prisma.match.count({ where: publicPlayerOutcomeWhere(w.pivotId, outcome) }));
    }
    const record = { wins: await kit.prisma.match.count({ where: publicPlayerOutcomeWhere(w.pivotId, 'win') }), losses: await kit.prisma.match.count({ where: publicPlayerOutcomeWhere(w.pivotId, 'loss') }) };
    expect(record.wins + record.losses).toBe(total);
    const profile = (await get(`players/${slug()}`).expect(200)).body.data as PublicPlayerProfile;
    expect(profile.record).toEqual(record);
  });

  it('excludes voided, non-official, unpublished-draw and cancelled-event matches', async () => {
    const all = await kit.prisma.match.findMany({ where: publicPlayerResultsByEntriesWhere(entryIds), select: { id: true, isVoided: true, status: true, draw: { select: { status: true } }, event: { select: { isCancelled: true, publishStatus: true } } } });
    expect(all.length).toBeGreaterThan(0);
    for (const m of all) expect(m).toMatchObject({ isVoided: false, status: 'OFFICIAL', draw: { status: 'PUBLISHED' }, event: { isCancelled: false, publishStatus: 'PUBLISHED' } });
    const loose = await kit.prisma.match.count({ where: { OR: [{ side1EntryId: { in: entryIds } }, { side2EntryId: { in: entryIds } }] } });
    expect(loose).toBeGreaterThan(all.length);
  });

  it('serves the results endpoint with one entry-id query and one transaction per request', async () => {
    const expected = await kit.prisma.match.count({ where: publicPlayerResultsWhere(w.pivotId) });
    const entryFind = vi.spyOn(kit.prisma.entry, 'findMany');
    const transaction = vi.spyOn(kit.prisma as PrismaService, '$transaction');
    try {
      const body = (await get(`players/${slug()}/results?page=2`).expect(200)).body.data as PublicPlayerResults;
      expect(body).toMatchObject({ page: 2, pageSize: PAGE_SIZE, total: expected });
      expect(body.items).toHaveLength(Math.min(PAGE_SIZE, Math.max(0, expected - PAGE_SIZE)));
      expect(entryFind).toHaveBeenCalledTimes(1);
      expect(transaction).toHaveBeenCalledTimes(1);
    } finally { entryFind.mockRestore(); transaction.mockRestore(); }
  });

  it('records EXPLAIN (ANALYZE, BUFFERS) of both shapes on the fixture', async () => {
    const oldShape = await explainSummary(kit.prisma, OLD_SHAPE_SQL, [w.pivotId, PAGE_SIZE]);
    const newShape = await explainSummary(kit.prisma, NEW_SHAPE_SQL, [entryIds, PAGE_SIZE]);
    const sideFilter = await explainSummary(kit.prisma, NEW_SHAPE_SIDE_SQL, [entryIds, PAGE_SIZE]);
    const counts = (await kit.prisma.$queryRawUnsafe<{ match: bigint; entry: bigint }[]>('SELECT (SELECT count(*) FROM "Match") AS match, (SELECT count(*) FROM "Entry") AS entry'))[0]!;
    const report = `EXPLAIN fixture rows: Match=${counts.match} Entry=${counts.entry} pivotEntries=${entryIds.length}\n${JSON.stringify({ oldShape, newShape, sideFilter }, null, 1)}`;
    // Optional evidence file for the phase result; nothing is written unless the path is given.
    if (process.env.EXPLAIN_REPORT_FILE) await writeFile(process.env.EXPLAIN_REPORT_FILE, report);
    // With sequential scans disabled the entry-id predicate must be able to use both side-entry indexes.
    expect(sideFilter.noSeqScan.relationsSeqScanned).not.toContain('Match');
    expect(sideFilter.noSeqScan.indexes.some((name) => /side1EntryId/.test(name))).toBe(true);
    expect(sideFilter.noSeqScan.indexes.some((name) => /side2EntryId/.test(name))).toBe(true);
  });
});
