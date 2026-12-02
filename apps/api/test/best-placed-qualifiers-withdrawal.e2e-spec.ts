import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PublicGroupsQuery } from '../src/modules/public-competition/public-groups.query.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { BestPlacedKit, ladder } from './support/best-placed-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { createScoringRule } from './support/group-test-helpers.js';
import { winWithOneGameLost } from './support/match-flow-helpers.js';

/** 3 groups of 4, 2 advance, 1 best third: a withdrawal after placement is a knockout withdrawal and never reshapes the table. */
describe('best-placed qualifiers: MAIN withdrawal after placement (real Postgres)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let fx: Fixtures;
  let ruleId: string;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    fx = await createEventFixtures(kit, cookie, ['MS']);
    ruleId = (await createScoringRule(kit, fx.tag, 'KEEP_PLAYED_RESULTS')).id;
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

  it('F: the table is empty at publish, then shows once every group is computed; MAIN withdrawals leave it unchanged', async () => {
    const bp = new BestPlacedKit(kit, cookie, fx, new DrawFixtureKit(kit, cookie, fx), ruleId);
    const { groupDrawId, mainId, groups } = await bp.setup('MS', { entries: 12, groupCount: 3, advance: 2, best: 1 });
    const slug = (await kit.prisma.event.update({ where: { id: fx.eventId }, data: { publishStatus: 'PUBLISHED' } })).slug;
    const adminTable = async () => (await kit.get(`${API}/draws/${groupDrawId}/groups`, cookie).expect(200)).body.data.bestPlaced;
    const publicTable = async () => (await kit.app.get(PublicGroupsQuery).groups(slug, 'MS'))!.bestPlaced!;
    const stored = async () => (await kit.prisma.groupStanding.findMany({ where: { group: { drawId: groupDrawId } }, orderBy: [{ groupId: 'asc' }, { entryId: 'asc' }], select: { entryId: true, qualified: true } }));

    // Standings rows exist from generation with null ranks: no arbitrary "thirds" are shown.
    expect((await adminTable()).rows).toEqual([]);
    expect((await publicTable()).rows).toEqual([]);
    await bp.playGroup(groups[0]!, ladder(false));
    await bp.playGroup(groups[1]!, ladder(true));
    expect((await publicTable()).rows).toEqual([]);
    await bp.playGroup(groups[2]!, ladder(true));
    expect((await publicTable()).rows).toHaveLength(3);
    expect((await bp.place(mainId)).status).toBe(200);

    const before = { admin: await adminTable(), pub: await publicTable(), stored: await stored() };
    expect(before.admin.rows.filter((r: { qualified: boolean }) => r.qualified)).toHaveLength(1);
    const withdraw = async (entryId: string) => {
      const draw = await kit.prisma.draw.findUniqueOrThrow({ where: { id: mainId } });
      const res = await bp.api.post(`/draws/${mainId}/withdraw-entry`, { entryId, reason: 'withdrawn', expectedVersion: draw.version });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    };
    await withdraw(bp.entryAt(groups[0]!, 3));
    await withdraw(bp.entryAt(groups[1]!, 1));

    expect(await adminTable()).toEqual(before.admin);
    expect(await publicTable()).toEqual(before.pub);
    expect(await stored()).toEqual(before.stored);

    const keep = await bp.matchBetween(groups[2]!, 1, 4);
    const format = (await bp.api.detail(keep.id)).format;
    const side = groups[2]!.slotOf.get(keep.side1EntryId!) === 1 ? 1 : 2;
    const amended = await bp.api.post(`/matches/${keep.id}/amend-scores`, { expectedVersion: keep.version, reason: 'typo in game scores', games: winWithOneGameLost(format, side) });
    expect(amended.status, JSON.stringify(amended.body)).toBe(200);
    expect((await adminTable()).rows.map((r: { entryId: string; qualified: boolean }) => [r.entryId, r.qualified])).toEqual(before.admin.rows.map((r: { entryId: string; qualified: boolean }) => [r.entryId, r.qualified]));
  }, 180_000);
});
