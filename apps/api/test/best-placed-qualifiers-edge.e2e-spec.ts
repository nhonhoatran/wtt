import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { BestPlacedKit, ladder, type GroupInfo } from './support/best-placed-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { createScoringRule } from './support/group-test-helpers.js';

const isBest = (p: { sourceRef: unknown }) => (p.sourceRef as { type?: string } | null)?.type === 'BEST_PLACED';

describe('best-placed qualifiers: exchange and spare slots (real Postgres)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let fx: Fixtures;
  let ruleId: string;
  let bp: BestPlacedKit;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    fx = await createEventFixtures(kit, cookie, ['MS', 'WS', 'MD']);
    ruleId = (await createScoringRule(kit, fx.tag, 'KEEP_PLAYED_RESULTS')).id;
    bp = new BestPlacedKit(kit, cookie, fx, new DrawFixtureKit(kit, cookie, fx), ruleId);
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    const matchIds = (await kit.prisma.match.findMany({ where: { eventId: fx?.eventId }, select: { id: true } })).map((m) => m.id);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: matchIds } } });
    await cleanupDraws(kit, Object.values(fx?.subEvents ?? {}), fx?.eventId);
    await cleanupFixtures(kit, fx);
    if (ruleId) await kit.prisma.groupScoringRule.deleteMany({ where: { id: ruleId } });
    await kit.close();
  }, 60_000);

  it('F: one best slot facing the winner of the candidate\'s own group is fixed by one recorded exchange', async () => {
    // 5 groups of 4, 2 advance, 1 best third: a fixable shape for M = 1 (N = 2, G = 5).
    const { groupDrawId, mainId, groups } = await bp.setup('MS', { entries: 20, groupCount: 5, advance: 2, best: 1 });
    const slot = (await bp.positions(mainId)).find(isBest)!;
    const partner = (await bp.positions(mainId)).find((p) => p.position === (slot.position % 2 === 1 ? slot.position + 1 : slot.position - 1))!;
    const facing = (partner.sourceRef as { type: string; group?: string } | null)?.group;
    expect(partner.sourceRef, 'the reserved slot faces a group place').toMatchObject({ type: 'GROUP_PLACE' });
    // Only the third of that group wins straight, so it is the one best third: the random fill would meet it first-round.
    for (const g of groups) await bp.playGroup(g, ladder(g.code !== facing));

    const res = await bp.place(mainId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.warnings).toBeUndefined();
    const after = (await bp.placementAudit(mainId)).after as { bestPlaced: { entryId: string; group: string }[]; exchanges: { from: number; to: number }[]; firstRoundClashes: number };
    expect(after.bestPlaced).toMatchObject([{ group: facing }]);
    expect(after.exchanges).toHaveLength(1);
    expect(after.firstRoundClashes).toBe(0);

    const groupOf = new Map(groups.flatMap((g: GroupInfo) => [...g.slotOf.keys()].map((id) => [id, g.code] as const)));
    const firstRound = await kit.prisma.match.findMany({ where: { drawId: mainId, round: { number: 1 }, side1EntryId: { not: null }, side2EntryId: { not: null } } });
    for (const m of firstRound) expect(groupOf.get(m.side1EntryId!), `match ${m.matchNo}`).not.toBe(groupOf.get(m.side2EntryId!));
    expect((await kit.prisma.draw.findUniqueOrThrow({ where: { id: groupDrawId } })).bestPlacedCount).toBe(1);
  }, 180_000);

  it('F: two withdrawals leave one third for two slots: the spare slot becomes a BYE and its opponent advances', async () => {
    const { groupDrawId, mainId, groups } = await bp.setup('WS', { entries: 9, groupCount: 3, advance: 2, best: 2 });
    for (const g of groups.slice(0, 2)) {
      const draw = await kit.prisma.draw.findUniqueOrThrow({ where: { id: groupDrawId } });
      const res = await bp.api.post(`/draws/${groupDrawId}/withdraw-entry`, { entryId: bp.entryAt(g, 3), reason: 'withdrawn', expectedVersion: draw.version });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    }
    for (const g of groups) await bp.playGroup(g, ladder(false));

    const res = await bp.place(mainId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const positions = await bp.positions(mainId);
    const seated = positions.filter((p) => isBest(p) && p.entryId);
    expect(seated.map((p) => p.entryId)).toEqual([bp.entryAt(groups[2]!, 3)]);
    const spare = positions.filter((p) => p.source === 'BYE');
    expect(spare).toHaveLength(1);

    const bye = await kit.prisma.match.findFirstOrThrow({ where: { drawId: mainId, round: { number: 1 }, resultType: 'BYE' } });
    expect(bye.status).toBe('OFFICIAL');
    const winner = bye.winnerSide === 1 ? bye.side1EntryId : bye.side2EntryId;
    expect(winner).toBeTruthy();
    const next = await kit.prisma.match.findUniqueOrThrow({ where: { id: bye.nextMatchId! } });
    expect([next.side1EntryId, next.side2EntryId]).toContain(winner);
    const after = (await bp.placementAudit(mainId)).after as { spareByeSlots: number; bestPlaced: unknown[] };
    expect(after).toMatchObject({ spareByeSlots: 1, bestPlaced: [expect.anything()] });
  }, 120_000);

  it('F: a shape where the clash cannot be avoided (N = 1, 2 groups, 1 best) still places and returns FIRST_ROUND_REMATCH', async () => {
    const { mainId, groups } = await bp.setup('MD', { entries: 8, groupCount: 2, advance: 1, best: 1 });
    const slot = (await bp.positions(mainId)).find(isBest)!;
    const partner = (await bp.positions(mainId)).find((p) => p.position === (slot.position % 2 === 1 ? slot.position + 1 : slot.position - 1))!;
    expect(partner.sourceRef, 'the reserved slot faces a group place').toMatchObject({ type: 'GROUP_PLACE' });
    // Only the runner-up of the facing group wins its matches cleanly, so it is the best runner-up: it must meet its own winner.
    for (const g of groups) await bp.playGroup(g, ladder(false, g.code !== (partner.sourceRef as { group: string }).group));

    const res = await bp.place(mainId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.warnings).toEqual(['FIRST_ROUND_REMATCH']);
    const after = (await bp.placementAudit(mainId)).after as { firstRoundClashes: number; warnings: string[]; exchanges: unknown[] };
    expect(after).toMatchObject({ firstRoundClashes: 1, warnings: ['FIRST_ROUND_REMATCH'], exchanges: [] });
  }, 120_000);
});
