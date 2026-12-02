import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { BestPlacedKit, ladder } from './support/best-placed-kit.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { createScoringRule } from './support/group-test-helpers.js';
import { addEntries, addRules, cleanupRankingWorld, createRankingWorld, loadRankingProcessors, type RankingWorld } from './support/ranking-test-kit.js';

describe('best-placed qualifiers in the ranking (real Postgres)', () => {
  let kit: AuthTestKit;
  let world: RankingWorld;
  let ruleId: string;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    world = await createRankingWorld(kit);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    if (world) {
      const matchIds = (await kit.prisma.match.findMany({ where: { eventId: world.eventId }, select: { id: true } })).map((m) => m.id);
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: matchIds } } });
      await cleanupDraws(kit, [world.subEventId], world.eventId);
      await cleanupRankingWorld(kit, [world]);
    }
    if (ruleId) await kit.prisma.groupScoringRule.deleteMany({ where: { id: ruleId } });
    await kit.close();
  }, 60_000);

  it('a seated best third earns knockout points, an unselected third earns the group-stage points', async () => {
    const cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    ruleId = (await createScoringRule(kit, world.tag, 'KEEP_PLAYED_RESULTS')).id;
    await addRules(kit, world, [
      { stageCode: 'W', points: 1000 },
      { stageCode: 'F', points: 700 },
      { stageCode: 'SF', points: 400 },
      { stageCode: 'QF', points: 200 },
      { stageCode: 'GROUP', points: 50, drawKind: 'GROUP' },
    ]);
    await addEntries(kit, world, 12);
    const fx = { eventId: world.eventId, subEvents: { MS: world.subEventId }, playerIds: [], tag: world.tag };
    const bp = new BestPlacedKit(kit, cookie, fx, undefined as never, ruleId);
    // 3 groups of 4, 2 advance, 1 best third: the MAIN has 7 players in an 8 bracket.
    const { groupDrawId, mainId, groups } = await bp.setup('MS', { entries: 0, groupCount: 3, advance: 2, best: 1 });
    await bp.playGroup(groups[0]!, ladder(false));
    await bp.playGroup(groups[1]!, ladder(true));
    await bp.playGroup(groups[2]!, ladder(true));
    expect((await bp.place(mainId)).status).toBe(200);
    await bp.api.playAllReady(mainId);

    const thirds = (await kit.prisma.groupStanding.findMany({ where: { group: { drawId: groupDrawId }, rank: 3 }, select: { entryId: true, qualified: true } }));
    expect(thirds.filter((t) => t.qualified).map((t) => t.entryId)).toEqual([bp.entryAt(groups[0]!, 3)]);

    const processors = await loadRankingProcessors();
    expect(await processors.recomputeSubEvent({ prisma: kit.prisma, enqueueRecompute: async () => {} }, world.subEventId)).toBe('recomputed');
    const ledger = new Map((await kit.prisma.rankingPointsEarned.findMany({ where: { subEventId: world.subEventId } })).map((r) => [r.entryId!, r.stageCode]));
    expect(['QF', 'SF', 'F', 'W']).toContain(ledger.get(bp.entryAt(groups[0]!, 3)));
    for (const g of [groups[1]!, groups[2]!]) expect(ledger.get(bp.entryAt(g, 3))).toBe('GROUP');
  }, 180_000);
});
