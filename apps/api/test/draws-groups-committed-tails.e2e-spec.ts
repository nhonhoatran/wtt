import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { RANKING_RECOMPUTE_DELAYED, RankingEnqueueService } from '../src/modules/ranking-jobs/ranking-enqueue.service.js';
import { PUBLIC_REFRESH_DELAYED, RevalidationEnqueueService } from '../src/modules/revalidation/revalidation-enqueue.service.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { createScoringRule } from './support/group-test-helpers.js';

/** Draw publish, post-publish edits and group admin: one commit, response built from it, post-commit tail fail-soft. */
describe('draws and groups post-commit tails (real Postgres + Redis)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let fx: Fixtures;
  let ruleId: string;
  const audits = (action: string, entityId: string) => kit.prisma.auditLog.count({ where: { action, entityId } });
  const failRefresh = () => vi.spyOn(kit.app.get(RevalidationEnqueueService), 'enqueue').mockRejectedValue(new Error('redis went away'));
  const failRanking = () => vi.spyOn(kit.app.get(RankingEnqueueService), 'enqueueRecompute').mockRejectedValue(new Error('ranking queue gone'));
  const post = (path: string, body: object = {}) => kit.write('post', `${API}${path}`, cookie, body);

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    fx = await createEventFixtures(kit, cookie, ['MS', 'WS', 'MD']);
    ruleId = (await createScoringRule(kit, fx.tag, 'KEEP_PLAYED_RESULTS')).id;
  }, 120_000);

  afterEach(() => vi.restoreAllMocks());

  afterAll(async () => {
    if (kit) {
      const draws = await kit.prisma.draw.findMany({ where: { subEventId: { in: Object.values(fx.subEvents) } }, select: { id: true, groups: { select: { id: true } } } });
      await kit.prisma.draw.deleteMany({ where: { id: { in: draws.map((d) => d.id) } } });
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: draws.flatMap((d) => [d.id, ...d.groups.map((g) => g.id)]) } } });
      await kit.prisma.eventMatchCounter.deleteMany({ where: { eventId: fx.eventId } });
      await cleanupFixtures(kit, fx);
      await kit.prisma.groupScoringRule.deleteMany({ where: { id: ruleId } });
      await kit.close();
    }
  }, 60_000);

  it('draw publish: a rejected refresh keeps the published draw with a warning and one audit row; a retry is refused', async () => {
    await new DrawFixtureKit(kit, cookie, fx).addEntries(fx.subEvents.MS!, 0, 4);
    const drawId = (await post(`/sub-events/${fx.subEvents.MS}/draws`, { kind: 'MAIN' }).expect(201)).body.data.id as string;
    failRefresh();
    const res = await post(`/draws/${drawId}/publish`, { expectedVersion: 0 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ data: { status: 'PUBLISHED' }, warnings: [PUBLIC_REFRESH_DELAYED] });
    vi.restoreAllMocks();
    expect((await kit.prisma.draw.findUniqueOrThrow({ where: { id: drawId } })).status).toBe('PUBLISHED');
    await post(`/draws/${drawId}/publish`, { expectedVersion: res.body.data.version }).expect(409);
    expect(await audits('draw.publish', drawId)).toBe(1);
  });

  it('post-publish withdraw: a failed ranking enqueue and a failed refresh keep the committed withdrawal', async () => {
    const entries = await new DrawFixtureKit(kit, cookie, fx).addEntries(fx.subEvents.WS!, 0, 4);
    const drawId = (await post(`/sub-events/${fx.subEvents.WS}/draws`, { kind: 'MAIN' }).expect(201)).body.data.id as string;
    const version = (await post(`/draws/${drawId}/publish`, { expectedVersion: 0 }).expect(200)).body.data.version as number;
    const refresh = failRefresh();
    const ranking = failRanking();
    const res = await post(`/draws/${drawId}/withdraw-entry`, { entryId: entries[0], reason: 'injury', expectedVersion: version });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.warnings).toEqual([PUBLIC_REFRESH_DELAYED, RANKING_RECOMPUTE_DELAYED]);
    refresh.mockRestore();
    ranking.mockRestore();
    expect((await kit.prisma.entry.findUniqueOrThrow({ where: { id: entries[0] } })).status).toBe('WITHDRAWN');
    expect(await audits('draw.withdrawEntry', drawId)).toBe(1);
    await post(`/draws/${drawId}/withdraw-entry`, { entryId: entries[0], reason: 'injury', expectedVersion: version }).expect(409);
    expect(await audits('draw.withdrawEntry', drawId)).toBe(1);
  });

  describe('group admin', () => {
    let groupId: string;
    let drawId: string;

    beforeAll(async () => {
      await kit.prisma.subEvent.update({ where: { id: fx.subEvents.MD }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: ruleId } });
      await new DrawFixtureKit(kit, cookie, fx).addEntries(fx.subEvents.MD!, 0, 3);
      drawId = (await post(`/sub-events/${fx.subEvents.MD}/draws`, { kind: 'GROUP' }).expect(201)).body.data.id;
      await post(`/draws/${drawId}/publish`, { expectedVersion: 0 }).expect(200);
      groupId = (await kit.prisma.group.findFirstOrThrow({ where: { drawId } })).id;
    }, 60_000);

    it('recompute answers from the transaction: failing post-commit group reads, refresh and ranking enqueue never give a 500', async () => {
      const prisma = kit.app.get(PrismaService);
      const reads = [vi.spyOn(prisma.group, 'findUnique'), vi.spyOn(prisma.group, 'findUniqueOrThrow')];
      reads.forEach((spy) => spy.mockRejectedValue(new Error('replica down')));
      failRefresh();
      failRanking();
      const res = await post(`/groups/${groupId}/recompute`);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.warnings).toEqual([PUBLIC_REFRESH_DELAYED, RANKING_RECOMPUTE_DELAYED]);
      expect(res.body.data).toMatchObject({ id: groupId, drawId });
      expect(res.body.data.members).toHaveLength(3);
      expect(await audits('group.recompute', groupId)).toBe(1);
    });

    it('manual ranks: a version conflict on retry changes nothing and audits nothing more', async () => {
      const group = await kit.prisma.group.findUniqueOrThrow({ where: { id: groupId } });
      const body = { ranks: {}, reason: 'no ties to settle', expectedVersion: group.version - 1 };
      const res = await kit.write('patch', `${API}/groups/${groupId}/manual-ranks`, cookie, body);
      expect(res.status).toBe(409);
      expect(await audits('group.manualRanks', groupId)).toBe(0);
    });
  });
});
