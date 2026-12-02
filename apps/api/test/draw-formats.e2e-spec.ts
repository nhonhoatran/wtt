import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { groupLayoutIssues, type BracketPositionData } from '@kamito/competition-engine';
import { AuthTestKit } from './support/auth-test-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { createScoringRule } from './support/group-test-helpers.js';

describe('draw formats: 1-4 per group, best-placed, third-place match (real Postgres)', () => {
  let kit: AuthTestKit;
  let adminCookie: string;
  let fx: Fixtures;
  let players: DrawFixtureKit;
  const ruleIds: string[] = [];

  const sub = (code: string) => fx.subEvents[code]!;
  const post = (path: string, body: object = {}) => kit.write('post', `${API}${path}`, adminCookie, body);
  const preview = (code: string, body: object) => post(`/sub-events/${sub(code)}/draws/preview`, body);
  const generate = (code: string, body: object) => post(`/sub-events/${sub(code)}/draws`, body);
  const setSwitch = (code: string, value: boolean) =>
    kit.write('patch', `${API}/events/${fx.eventId}/sub-events/${sub(code)}`, adminCookie, { hasThirdPlaceMatch: value });
  const positionsOf = (drawId: string) => kit.prisma.bracketPosition.findMany({ where: { drawId }, orderBy: { position: 'asc' } });
  const asData = (rows: Awaited<ReturnType<typeof positionsOf>>) => rows as unknown as BracketPositionData[];

  async function publishedGroupDraw(code: string, body: object) {
    const created = await generate(code, { kind: 'GROUP', ...body }).expect(201);
    await post(`/draws/${created.body.data.id}/publish`, { expectedVersion: 0 }).expect(200);
    return created.body.data as { id: string; bestPlacedCount: number | null };
  }

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    fx = await createEventFixtures(kit, adminCookie, ['MS', 'WS', 'MD', 'WD']);
    players = new DrawFixtureKit(kit, adminCookie, fx);
    const rule = await createScoringRule(kit, fx.tag, null);
    ruleIds.push(rule.id);
    await kit.prisma.subEvent.updateMany({ where: { id: { in: [sub('MS'), sub('WS')] } }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: rule.id } });
    await players.addEntries(sub('MS'), 0, 20);
    await players.addEntries(sub('WS'), 0, 16);
    await players.addEntries(sub('MD'), 0, 8);
    await players.addEntries(sub('WD'), 0, 3);
  }, 180_000);

  afterAll(async () => {
    if (kit) {
      const draws = await kit.prisma.draw.findMany({ where: { subEventId: { in: Object.values(fx?.subEvents ?? {}) } }, select: { id: true, groups: { select: { id: true } } } });
      const entityIds = draws.flatMap((d) => [d.id, ...d.groups.map((g) => g.id)]);
      await kit.prisma.draw.deleteMany({ where: { id: { in: draws.map((d) => d.id) } } });
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: entityIds } } });
      await kit.prisma.eventMatchCounter.deleteMany({ where: { eventId: fx?.eventId } });
      await cleanupFixtures(kit, fx);
      await kit.prisma.groupScoringRule.deleteMany({ where: { id: { in: ruleIds } } });
      await kit.close();
    }
  }, 60_000);

  it('previews 20 entries x 5 groups advancing 3 as a 16-bracket with best-placed 0', async () => {
    const res = await preview('MS', { kind: 'GROUP', groupCount: 5, advancePerGroup: 3 }).expect(200);
    expect(res.body.data).toMatchObject({ size: 16, byeCount: 1, groupCount: 5 });
    expect(res.body.data.params).toMatchObject({ advancePerGroup: 3, bestPlacedCount: 0 });
    expect(res.body.data.defaults.bestPlacedCount).toBe(0);
  });

  it('refuses impossible shapes in Vietnamese with stable codes', async () => {
    const tooMany = await preview('MS', { kind: 'GROUP', groupCount: 6, advancePerGroup: 3 }).expect(422);
    expect(tooMany.body.error).toMatchObject({ code: 'ADVANCE_TOO_LARGE', message: 'Số người đi tiếp mỗi bảng phải ít hơn số VĐV của bảng nhỏ nhất.' });
    const best = await preview('MS', { kind: 'GROUP', groupCount: 5, advancePerGroup: 1, bestPlacedCount: 5 }).expect(422);
    expect(best.body.error).toMatchObject({ code: 'BEST_PLACED_TOO_MANY', message: 'Số suất nhì bảng tốt nhất phải ít hơn số bảng.' });
    await generate('MS', { kind: 'GROUP', groupCount: 5, advancePerGroup: 2, bestPlacedCount: 5 }).expect(422);
    await preview('MS', { kind: 'GROUP', groupCount: 5, advancePerGroup: 5 }).expect(422);
  });

  it('keeps old formats working: advance 1 and 2 preview unchanged', async () => {
    const one = await preview('MS', { kind: 'GROUP', groupCount: 4, advancePerGroup: 1 }).expect(200);
    expect(one.body.data.size).toBe(4);
    const two = await preview('MS', { kind: 'GROUP', groupCount: 4, advancePerGroup: 2 }).expect(200);
    expect(two.body.data.size).toBe(8);
  });

  describe('advance 2 + best 2 in 4 groups, third-place switch on', () => {
    let groupDrawId: string;
    let mainId: string;

    it('stores bestPlacedCount on the GROUP draw (null when none) and allows the switch before a MAIN exists', async () => {
      await setSwitch('WS', true).expect(200);
      await setSwitch('WS', false).expect(200);
      await setSwitch('WS', true).expect(200);
      const group = await publishedGroupDraw('WS', { groupCount: 4, advancePerGroup: 2, bestPlacedCount: 2 });
      groupDrawId = group.id;
      expect(group.bestPlacedCount).toBe(2);
      expect((await kit.prisma.draw.findUniqueOrThrow({ where: { id: groupDrawId } })).bestPlacedCount).toBe(2);
      const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: groupDrawId, action: 'draw.generate' } });
      expect(JSON.stringify(audit.after)).toContain('"bestPlacedCount":2');
      await setSwitch('WS', false).expect(200);
      await setSwitch('WS', true).expect(200);
    });

    it('generates the MAIN with places 1-2, two best-placed slots and the 3P match', async () => {
      const main = await generate('WS', { kind: 'MAIN' }).expect(201);
      mainId = main.body.data.id;
      expect(main.body.data).toMatchObject({ size: 16, params: { bestPlacedCount: 2, thirdPlaceMatch: true } });
      const positions = await positionsOf(mainId);
      const best = positions.filter((p) => p.source === 'BEST_PLACED');
      expect(best).toHaveLength(2);
      expect(best.every((p) => (p.sourceRef as { place: number }).place === 3)).toBe(true);
      expect(positions.filter((p) => p.source === 'GROUP_PLACE')).toHaveLength(8);
      const rounds = await kit.prisma.round.findMany({ where: { drawId: mainId }, orderBy: { number: 'asc' } });
      expect(rounds.at(-1)).toMatchObject({ code: '3P', number: 5 });
      const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: mainId, action: 'draw.generate' } });
      expect(JSON.stringify(audit.after)).toContain('separationRelaxed');
    });

    it('locks the switch once a MAIN draft exists, then once it is published', async () => {
      const draft = await setSwitch('WS', false).expect(409);
      expect(draft.body.error).toMatchObject({ code: 'SUB_EVENT_HAS_DRAFT_DRAW', fields: { hasThirdPlaceMatch: 'Đã khóa vì nội dung đã có nhánh chính' } });
      await setSwitch('WS', true).expect(200);
      await post(`/draws/${mainId}/publish`, { expectedVersion: 0 }).expect(200);
      expect((await setSwitch('WS', false).expect(409)).body.error.code).toBe('SUB_EVENT_RULES_LOCKED');
    });
  });

  it('advance 4 in 4 groups of 5: main positions have no seeding, halves or first-round clashes', async () => {
    const group = await publishedGroupDraw('MS', { groupCount: 4, advancePerGroup: 4 });
    const main = await generate('MS', { kind: 'MAIN' }).expect(201);
    expect(main.body.data).toMatchObject({ size: 16, byeCount: 0 });
    const issues = groupLayoutIssues(asData(await positionsOf(main.body.data.id)), 16, ['A', 'B', 'C', 'D']);
    expect(issues).toMatchObject({ seeding: 0, halves: 0, firstRound: 0 });
    expect(group.bestPlacedCount).toBeNull();
  });

  it('adds a 3P match to a plain knockout: SF losers link to it on sides 1 and 2', async () => {
    await setSwitch('MD', true).expect(200);
    const created = await generate('MD', { kind: 'MAIN' }).expect(201);
    const drawId = created.body.data.id as string;
    const matches = await kit.prisma.match.findMany({ where: { drawId }, include: { round: true }, orderBy: { matchNo: 'asc' } });
    const third = matches.find((m) => m.round.code === '3P')!;
    const final = matches.find((m) => m.round.code === 'F')!;
    expect(third.round.number).toBe(4);
    expect(third.matchNo).toBe(final.matchNo - 1);
    const semis = matches.filter((m) => m.round.number === 2);
    expect(semis.map((m) => [m.loserNextMatchId, m.loserNextMatchSide])).toEqual([[third.id, 1], [third.id, 2]]);
    expect([third.side1Source, third.side2Source]).toEqual([expect.objectContaining({ type: 'LOSER_OF' }), expect.objectContaining({ type: 'LOSER_OF' })]);
  });

  it('refuses a third-place match on a bracket that cannot have one', async () => {
    await setSwitch('WD', true).expect(200);
    for (const call of [preview, generate]) {
      const res = await call('WD', { kind: 'MAIN' }).expect(422);
      expect(res.body.error.code).toBe('THIRD_PLACE_TOO_SMALL');
      expect(res.body.error.message).toContain('Tắt “Có trận tranh hạng Ba”');
    }
  });

  describe('default advance setting above what the groups allow', () => {
    const KEY = 'draw.defaultAdvancePerGroup';
    let before: { value: unknown } | null;

    beforeAll(async () => {
      const rule = await createScoringRule(kit, `${fx.tag}d`, null);
      ruleIds.push(rule.id);
      await kit.prisma.subEvent.update({ where: { id: sub('WD') }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: rule.id } });
      await players.addEntries(sub('WD'), 3, 6);
      before = await kit.prisma.appSetting.findUnique({ where: { key: KEY }, select: { value: true } });
      await kit.write('put', `${API}/settings/${KEY}`, adminCookie, { value: 3 }).expect(200);
    });

    afterAll(async () => {
      if (before) await kit.prisma.appSetting.update({ where: { key: KEY }, data: { value: before.value as never } });
      else await kit.prisma.appSetting.deleteMany({ where: { key: KEY } });
    });

    it('clamps only the default: the wizard defaults call works, an explicit value is still refused', async () => {
      const res = await preview('WD', { kind: 'GROUP' }).expect(200);
      expect(res.body.data.params).toMatchObject({ groupCount: 3, advancePerGroup: 2 });
      expect(res.body.data.seedCount).toBeGreaterThan(0);
      expect((await preview('WD', { kind: 'GROUP', advancePerGroup: 3 }).expect(422)).body.error.code).toBe('ADVANCE_TOO_LARGE');
    });
  });
});
