import { buildPrismaClientOptions, PrismaClient } from '@kamito/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../src/common/audit/audit.service.js';
import { API_ENV } from '../src/common/config/app-config.module.js';
import type { ApiEnv } from '../src/common/config/env-schema.js';
import { CommittedWriteRunner } from '../src/common/write/committed-write-runner.js';
import { fillBestPlaced } from '../src/modules/draws/best-placed-fill.js';
import { GroupQualifierService } from '../src/modules/draws/group-qualifier.service.js';
import { toPositionData } from '../src/modules/draws/draw-position-io.js';
import { GroupStandingsService } from '../src/modules/groups/group-standings.service.js';
import { loadBestPlaced } from '../src/modules/groups/best-placed-loader.js';
import { RankingEnqueueService } from '../src/modules/ranking-jobs/ranking-enqueue.service.js';
import { RevalidationEnqueueService } from '../src/modules/revalidation/revalidation-enqueue.service.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { BestPlacedKit, ladder, type GroupInfo } from './support/best-placed-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { createScoringRule } from './support/group-test-helpers.js';

const SHAPE = { entries: 96, groupCount: 24, advance: 2, best: 8 };
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/**
 * Evidence only (no optimisation claim): fixture dimensions, elapsed ms and statement count of placement and assignBestPlaced
 * on a large supported shape. Opt-in (about 1 minute of setup): run with API_TIMING=1 and --silent=false so the TIMING lines show.
 * The statement count includes reads after commit (revalidation tag context).
 */
describe.runIf(process.env.API_TIMING === '1')('placement and assignBestPlaced on a large shape (real Postgres)', () => {
  let kit: AuthTestKit;
  let counting: PrismaClient;
  let fx: Fixtures;
  let ruleId: string;
  let bp: BestPlacedKit;
  let mainId: string;
  let groupDrawId: string;
  let groups: GroupInfo[];
  const queries: string[] = [];

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    fx = await createEventFixtures(kit, cookie, ['MS']);
    ruleId = (await createScoringRule(kit, fx.tag, 'KEEP_PLAYED_RESULTS')).id;
    bp = new BestPlacedKit(kit, cookie, fx, new DrawFixtureKit(kit, cookie, fx), ruleId);
    ({ mainId, groupDrawId, groups } = await bp.setup('MS', SHAPE));
    for (const g of groups) await bp.playGroup(g, ladder(true));
    counting = new PrismaClient({ ...buildPrismaClientOptions({ connectionString: kit.app.get<ApiEnv>(API_ENV).DATABASE_URL }), log: [{ emit: 'event', level: 'query' }] });
    (counting as unknown as { $on: (event: 'query', cb: (q: { query: string }) => void) => void }).$on('query', (q) => queries.push(q.query));
  }, 600_000);

  afterAll(async () => {
    if (!kit) return;
    await counting?.$disconnect();
    const matchIds = (await kit.prisma.match.findMany({ where: { eventId: fx?.eventId }, select: { id: true } })).map((m) => m.id);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: matchIds } } });
    await cleanupDraws(kit, Object.values(fx?.subEvents ?? {}), fx?.eventId);
    await cleanupFixtures(kit, fx);
    if (ruleId) await kit.prisma.groupScoringRule.deleteMany({ where: { id: ruleId } });
    await kit.close();
  }, 120_000);

  it('records placement elapsed ms and statement count', async () => {
    const main = await kit.prisma.draw.findUniqueOrThrow({ where: { id: mainId } });
    const service = new GroupQualifierService(counting as never, new CommittedWriteRunner(counting as never, kit.app.get(RevalidationEnqueueService), kit.app.get(RankingEnqueueService)), new AuditService(counting as never), kit.app.get(GroupStandingsService));
    // A placed bracket holds entries, not group slots, so one state allows one placement: n = 1 per run (run the spec again for another sample).
    queries.length = 0;
    const t0 = performance.now();
    await service.place(mainId, main.version);
    const elapsed = [Math.round(performance.now() - t0)];
    const counts = [queries.filter((q) => !/^\s*(BEGIN|COMMIT)/i.test(q)).length];
    const positions = await kit.prisma.bracketPosition.count({ where: { drawId: mainId } });
    console.log(`TIMING place fixture=${SHAPE.entries} entries/${SHAPE.groupCount} groups of 4/advance ${SHAPE.advance}/best ${SHAPE.best}/bracket ${positions} ms=${elapsed.join(',')} median=${median(elapsed)} statements=${counts.join(',')}`);
    expect(positions).toBe(64);
    expect(median(elapsed)).toBeLessThan(15_000);
  }, 120_000);

  it('records assignBestPlaced (fillBestPlaced) elapsed ms', async () => {
    const rows = await kit.prisma.bracketPosition.findMany({ where: { drawId: mainId }, orderBy: { position: 'asc' } });
    const table = await kit.prisma.$transaction((tx) => loadBestPlaced(tx, groupDrawId));
    expect(table).not.toBeNull();
    const elapsed: number[] = [];
    for (let run = 0; run < 5; run++) {
      const t0 = performance.now();
      const fill = fillBestPlaced({ positions: rows.map(toPositionData), table: table!, groupCodes: groups.map((g) => g.code), placementSeed: `bench-${run}` });
      elapsed.push(Number((performance.now() - t0).toFixed(1)));
      expect(fill.bestPlaced).toHaveLength(SHAPE.best);
    }
    console.log(`TIMING assignBestPlaced slots=${SHAPE.best} groups=${SHAPE.groupCount} ms=${elapsed.join(',')} median=${median(elapsed)}`);
    expect(median(elapsed)).toBeLessThan(5000);
  }, 60_000);
});
