import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { MatchApi } from './support/match-flow-helpers.js';

/** Two tied blocks in one finished group (1 qualifier): a hand-made order for the top block, a lot for the bottom one. */
describe('manual ranks of one block survive overriding another block (real Postgres)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let fx: Fixtures;
  let ruleId: string;
  let groupId: string;
  let bySlot: Map<number, string>;

  const standings = () => kit.prisma.groupStanding.findMany({ where: { groupId }, orderBy: { rank: 'asc' } });
  const patch = async (ranks: Record<string, number>) => {
    const group = await kit.prisma.group.findUniqueOrThrow({ where: { id: groupId } });
    return kit.write('patch', `${API}/groups/${groupId}/manual-ranks`, cookie, { ranks, reason: 'BTC xếp tay', expectedVersion: group.version });
  };

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    const api = new MatchApi(kit, cookie);
    fx = await createEventFixtures(kit, cookie, ['MD']);
    const sub = fx.subEvents.MD!;
    ruleId = (
      await kit.prisma.groupScoringRule.create({
        data: { name: `Lot block ${fx.tag}`, pointsWin: 2, pointsLoss: 1, pointsWalkoverLoss: 0, pointsUnfinishedLoss: 0, unfinishedMatchScoring: 'COUNT_PLAYED_ONLY', withdrawalPolicy: 'KEEP_PLAYED_RESULTS', tiebreakers: ['GAME_RATIO', 'DRAW_OF_LOTS'], autoDrawLots: true },
      })
    ).id;
    await kit.prisma.subEvent.update({ where: { id: sub }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: ruleId, hasQualifying: false } });
    await new DrawFixtureKit(kit, cookie, fx).addEntries(sub, 0, 4);
    const created = await kit.write('post', `${API}/sub-events/${sub}/draws`, cookie, { kind: 'GROUP', groupCount: 1, advancePerGroup: 1 }).expect(201);
    await kit.write('post', `${API}/draws/${created.body.data.id}/publish`, cookie, { expectedVersion: created.body.data.version }).expect(200);
    const group = await kit.prisma.group.findFirstOrThrow({ where: { drawId: created.body.data.id }, include: { members: true } });
    groupId = group.id;
    const slotOf = new Map(group.members.map((m) => [m.entryId, m.slot]));
    bySlot = new Map(group.members.map((m) => [m.slot, m.entryId]));
    // Slots 1 and 2 beat slots 3 and 4; the 1-2 and 3-4 matches are voided, so {1,2} and {3,4} stay tied inside their blocks.
    for (const m of await kit.prisma.match.findMany({ where: { groupId } })) {
      const [a, b] = [slotOf.get(m.side1EntryId!)!, slotOf.get(m.side2EntryId!)!];
      if (Math.abs(a - b) === 1 && Math.min(a, b) % 2 === 1) await kit.prisma.match.update({ where: { id: m.id }, data: { isVoided: true } });
      else expect((await api.win(m.id, a < b ? 1 : 2)).status).toBe(200);
    }
    await kit.write('post', `${API}/groups/${groupId}/recompute`, cookie).expect(200);
  }, 240_000);

  afterAll(async () => {
    if (!kit) return;
    const matchIds = (await kit.prisma.match.findMany({ where: { eventId: fx?.eventId }, select: { id: true } })).map((m) => m.id);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: [groupId, ...matchIds].filter(Boolean) } } });
    await cleanupDraws(kit, Object.values(fx?.subEvents ?? {}), fx?.eventId);
    await cleanupFixtures(kit, fx);
    if (ruleId) await kit.prisma.groupScoringRule.deleteMany({ where: { id: ruleId } });
    await kit.close();
  }, 120_000);

  it('starts with both blocks decided by lot', async () => {
    const rows = await standings();
    expect(rows.map((r) => r.byLot)).toEqual([true, true, true, true]);
    expect(new Set(rows.slice(0, 2).map((r) => r.entryId))).toEqual(new Set([bySlot.get(1), bySlot.get(2)]));
  });

  it('keeps the top block order and its qualifier when the full payload is sent', async () => {
    const [s1, s2, s3, s4] = [1, 2, 3, 4].map((slot) => bySlot.get(slot)!) as [string, string, string, string];
    expect((await patch({ [s2]: 1, [s1]: 2 })).status).toBe(200);
    expect((await patch({ [s2]: 1, [s1]: 2, [s4]: 3, [s3]: 4 })).status).toBe(200);
    const rows = await standings();
    expect(rows.map((r) => r.entryId)).toEqual([s2, s1, s4, s3]);
    expect(rows.map((r) => r.manualRank)).toEqual([1, 2, 3, 4]);
    expect(rows.filter((r) => r.qualified).map((r) => r.entryId)).toEqual([s2]);
  });

  it('the API replaces all manual ranks, so a payload with only the bottom block hands the top block back to the lot', async () => {
    const [s1, s2, s3, s4] = [1, 2, 3, 4].map((slot) => bySlot.get(slot)!) as [string, string, string, string];
    expect((await patch({ [s3]: 3, [s4]: 4 })).status).toBe(200);
    const rows = await standings();
    expect(rows.filter((r) => [s1, s2].includes(r.entryId)).every((r) => r.manualRank === null && r.byLot)).toBe(true);
  });
});
