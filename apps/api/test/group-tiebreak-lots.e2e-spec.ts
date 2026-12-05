import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { MatchApi } from './support/match-flow-helpers.js';
import { publicGet } from './support/public-api-kit.js';

type Member = { entryId: string; slot: number };
type Group = { id: string; code: string; members: Member[] };

describe('automatic lot and disqualified-loss points for group ties (real Postgres)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let fx: Fixtures;
  let api: MatchApi;
  const ruleIds: string[] = [];
  let lotRuleId: string;
  let offRuleId: string;
  let xdGroupDrawId: string;
  let xdMainId: string;
  let slug: string;
  let groupA: Group;
  let groupB: Group;
  let mdGroup: Group;

  const sub = (code: string) => fx.subEvents[code]!;
  const rulePayload = (name: string, extra: object = {}) => ({
    name: `Lot ${fx.tag} ${name}`,
    pointsWin: 2,
    pointsLoss: 1,
    pointsWalkoverLoss: 0,
    pointsUnfinishedLoss: 1,
    unfinishedMatchScoring: 'COUNT_PLAYED_ONLY',
    tiebreakers: ['GAME_RATIO', 'POINT_RATIO', 'DRAW_OF_LOTS'],
    ...extra,
  });
  const postRule = (name: string, extra: object = {}) => kit.write('post', `${API}/group-scoring-rules`, cookie, rulePayload(name, extra));
  const patchRule = (id: string, body: object) => kit.write('patch', `${API}/group-scoring-rules/${id}`, cookie, body);
  const newRule = async (name: string, extra: object = {}) => {
    const res = await postRule(name, extra).expect(201);
    ruleIds.push(res.body.data.id);
    return res.body.data.id as string;
  };
  const publish = async (subEventId: string, body: object) => {
    const created = await kit.write('post', `${API}/sub-events/${subEventId}/draws`, cookie, body).expect(201);
    await kit.write('post', `${API}/draws/${created.body.data.id}/publish`, cookie, { expectedVersion: created.body.data.version }).expect(200);
    return created.body.data.id as string;
  };
  const groupsOf = async (drawId: string): Promise<Group[]> => {
    const rows = await kit.prisma.group.findMany({ where: { drawId }, orderBy: { code: 'asc' }, include: { members: true } });
    return rows.map((g) => ({ id: g.id, code: g.code, members: g.members }));
  };
  const standings = (groupId: string) => kit.prisma.groupStanding.findMany({ where: { groupId }, orderBy: { rank: 'asc' } });
  const lotAudits = (groupId: string) => kit.prisma.auditLog.findMany({ where: { entity: 'Group', entityId: groupId, action: 'group.autoLot' } });

  /** Plays every open match of the group; `winnerSlot` picks the winning slot, `dq` the pair that ends disqualified. */
  async function play(group: Group, winnerSlot: (a: number, b: number) => number, dq?: [number, number]) {
    const slot = new Map(group.members.map((m) => [m.entryId, m.slot]));
    for (const m of await kit.prisma.match.findMany({ where: { groupId: group.id, status: 'SCHEDULED' }, orderBy: { matchNo: 'asc' } })) {
      const a = slot.get(m.side1EntryId!)!;
      const b = slot.get(m.side2EntryId!)!;
      const side = winnerSlot(a, b) === a ? 1 : 2;
      const detail = await api.detail(m.id);
      const isDq = dq !== undefined && Math.min(a, b) === dq[0] && Math.max(a, b) === dq[1];
      const res = isDq
        ? await api.post(`/matches/${m.id}/confirm`, { expectedVersion: detail.version, resultType: 'DISQUALIFIED', winnerSide: side, games: [] })
        : await api.win(m.id, side);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    }
  }
  const cycle = (a: number, b: number) => ({ '1-2': 1, '2-3': 2, '1-3': 3 } as Record<string, number>)[`${Math.min(a, b)}-${Math.max(a, b)}`]!;
  const strict = (a: number, b: number) => Math.min(a, b);

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    api = new MatchApi(kit, cookie);
    fx = await createEventFixtures(kit, cookie, ['XD', 'MD']);
    slug = (await kit.prisma.event.findUniqueOrThrow({ where: { id: fx.eventId }, select: { slug: true } })).slug;
    lotRuleId = await newRule('on', { pointsDisqualifiedLoss: 0, autoDrawLots: true });
    offRuleId = await newRule('off');
    await kit.prisma.subEvent.update({ where: { id: sub('XD') }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: lotRuleId, hasQualifying: false } });
    await kit.prisma.subEvent.update({ where: { id: sub('MD') }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: offRuleId, hasQualifying: false } });
    const players = new DrawFixtureKit(kit, cookie, fx);
    await players.addEntries(sub('XD'), 0, 6);
    await players.addEntries(sub('MD'), 0, 3);
    xdGroupDrawId = await publish(sub('XD'), { kind: 'GROUP', groupCount: 2, advancePerGroup: 2 });
    xdMainId = await publish(sub('XD'), { kind: 'MAIN' });
    [groupA, groupB] = await groupsOf(xdGroupDrawId) as [Group, Group];
    mdGroup = (await groupsOf(await publish(sub('MD'), { kind: 'GROUP' })))[0]!;
  }, 240_000);

  afterAll(async () => {
    if (!kit) return;
    const groupIds = [groupA?.id, groupB?.id, mdGroup?.id].filter(Boolean) as string[];
    const matchIds = (await kit.prisma.match.findMany({ where: { eventId: fx?.eventId }, select: { id: true } })).map((m) => m.id);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: [...groupIds, ...matchIds, xdGroupDrawId, xdMainId].filter(Boolean) } } });
    await cleanupDraws(kit, Object.values(fx?.subEvents ?? {}), fx?.eventId);
    await cleanupFixtures(kit, fx);
    await kit.prisma.groupScoringRule.deleteMany({ where: { id: { in: ruleIds } } });
    await kit.close();
  }, 120_000);

  it('validates the rule fields and requires DRAW_OF_LOTS for automatic lots', async () => {
    const noCriterion = await postRule('bad', { autoDrawLots: true, tiebreakers: ['GAME_RATIO'] }).expect(422);
    expect(noCriterion.body.error.fields.autoDrawLots).toBe('Thêm tiêu chí “Bốc thăm” vào danh sách tiêu chí trước');
    const notLast = await postRule('first', { autoDrawLots: true, tiebreakers: ['DRAW_OF_LOTS', 'GAME_RATIO'] }).expect(422);
    expect(notLast.body.error.fields.autoDrawLots).toContain('cuối danh sách');
    await postRule('lots-off-first', { autoDrawLots: false, tiebreakers: ['DRAW_OF_LOTS', 'GAME_RATIO'] }).expect(201).then((r) => ruleIds.push(r.body.data.id));
    await postRule('range', { pointsDisqualifiedLoss: 101 }).expect(422);
    await postRule('negative', { pointsDisqualifiedLoss: -1 }).expect(422);
    const fresh = await newRule('fresh');
    expect((await patchRule(fresh, { autoDrawLots: true, pointsDisqualifiedLoss: 0 }).expect(200)).body.data).toMatchObject({ autoDrawLots: true, pointsDisqualifiedLoss: 0 });
    // The merged row is checked: dropping the criterion while lots are on is refused, turning lots off first is fine.
    expect((await patchRule(fresh, { tiebreakers: ['GAME_RATIO'] }).expect(422)).body.error.fields).toHaveProperty('autoDrawLots');
    expect((await patchRule(fresh, { tiebreakers: ['GAME_RATIO'], autoDrawLots: false, pointsDisqualifiedLoss: null }).expect(200)).body.data).toMatchObject({ autoDrawLots: false, pointsDisqualifiedLoss: null });
  });

  it('defaults to today: a rule without the new fields keeps lots off and disqualified loss null', async () => {
    const row = await kit.prisma.groupScoringRule.findUniqueOrThrow({ where: { id: offRuleId } });
    expect([row.autoDrawLots, row.pointsDisqualifiedLoss]).toEqual([false, null]);
  });

  it('locks both fields once a draw uses the rule, keeping the default-rule index', async () => {
    const res = await patchRule(lotRuleId, { autoDrawLots: false, pointsDisqualifiedLoss: 5 }).expect(409);
    expect(res.body.error.code).toBe('GROUP_SCORING_RULE_LOCKED');
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['autoDrawLots', 'pointsDisqualifiedLoss']);
    await patchRule(lotRuleId, { autoDrawLots: true, pointsDisqualifiedLoss: 0 }).expect(200);
    const defaults = await kit.prisma.groupScoringRule.count({ where: { isDefault: true } });
    expect(defaults).toBeLessThanOrEqual(1);
  });

  it('scores a disqualified loss as 0 with the rule set and as the unfinished-loss points when null', async () => {
    await play(groupB, strict, [1, 2]);
    await play(mdGroup, strict, [1, 2]);
    const pointsOf = async (group: Group, slot: number) =>
      (await standings(group.id)).find((s) => s.entryId === group.members.find((m) => m.slot === slot)!.entryId)!.matchPoints;
    // Slot 2 lost to slot 1 by disqualification and beat slot 3 normally (2 points).
    expect(await pointsOf(groupB, 2)).toBe(0 + 2);
    expect(await pointsOf(mdGroup, 2)).toBe(1 + 2);
    expect((await standings(groupB.id)).every((s) => !s.byLot)).toBe(true);
  });

  it('orders a finished three-way tie by lot on the last confirm, with one audit and no seed in it', async () => {
    await play(groupA, cycle);
    const rows = await standings(groupA.id);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(rows.every((r) => r.byLot && !r.needsManualTiebreak && r.manualRank === null)).toBe(true);
    expect(rows.map((r) => r.qualified)).toEqual([true, true, false]);
    const audits = await lotAudits(groupA.id);
    expect(audits).toHaveLength(1);
    const draw = await kit.prisma.draw.findUniqueOrThrow({ where: { id: xdGroupDrawId } });
    expect(JSON.stringify(audits[0]!.after)).not.toContain(draw.randomSeed);
    expect(audits[0]!.after).toMatchObject({ drawId: xdGroupDrawId, groupCode: groupA.code, lots: rows.map((r) => ({ entryId: r.entryId, rank: r.rank })) });
  });

  it('reproduces the same order on recompute without a new audit', async () => {
    const before = (await standings(groupA.id)).map((r) => [r.entryId, r.rank]);
    await kit.write('post', `${API}/groups/${groupA.id}/recompute`, cookie).expect(200);
    await kit.write('post', `${API}/groups/${groupA.id}/recompute`, cookie).expect(200);
    expect((await standings(groupA.id)).map((r) => [r.entryId, r.rank])).toEqual(before);
    expect(await lotAudits(groupA.id)).toHaveLength(1);
  });

  it('returns byLot in the admin group view and the public groups page', async () => {
    const admin = (await kit.get(`${API}/draws/${xdGroupDrawId}/groups`, cookie).expect(200)).body.data.groups as { code: string; standings: { byLot: boolean }[] }[];
    expect(admin.find((g) => g.code === groupA.code)!.standings.map((s) => s.byLot)).toEqual([true, true, true]);
    expect(admin.find((g) => g.code === groupB.code)!.standings.map((s) => s.byLot)).toEqual([false, false, false]);
    await kit.prisma.event.update({ where: { id: fx.eventId }, data: { publishStatus: 'PUBLISHED' } });
    const pub = (await publicGet(kit, process.env.SSR_INTERNAL_SECRET!, `events/${slug}/groups/XD`).expect(200)).body.data.groups as { code: string; standings: { byLot: boolean; rank: number }[] }[];
    expect(pub.find((g) => g.code === groupA.code)!.standings.map((s) => [s.rank, s.byLot])).toEqual([[1, true], [2, true], [3, true]]);
    expect(pub.find((g) => g.code === groupB.code)!.standings.every((s) => s.byLot === false)).toBe(true);
  });

  it('lets manual ranks override a lot: byLot clears and the audit records the change', async () => {
    const lotOrder = (await standings(groupA.id)).map((r) => r.entryId);
    const reversed = [...lotOrder].reverse();
    const group = await kit.prisma.group.findUniqueOrThrow({ where: { id: groupA.id } });
    const ranks = Object.fromEntries(reversed.map((id, i) => [id, i + 1]));
    await kit.write('patch', `${API}/groups/${groupA.id}/manual-ranks`, cookie, { ranks, reason: 'BTC xếp tay thay bốc thăm', expectedVersion: group.version }).expect(200);
    const rows = await standings(groupA.id);
    expect(rows.map((r) => r.entryId)).toEqual(reversed);
    expect(rows.every((r) => !r.byLot && !r.needsManualTiebreak && r.manualRank === r.rank)).toBe(true);
    const audits = await lotAudits(groupA.id);
    expect(audits).toHaveLength(2);
    const cleared = audits.find((a) => (a.after as { lots: unknown[] }).lots.length === 0)!;
    expect((cleared.before as { lots: { entryId: string }[] }).lots.map((l) => l.entryId)).toEqual(lotOrder);
    expect(await kit.prisma.auditLog.count({ where: { entityId: groupA.id, action: 'group.manualRanks' } })).toBe(1);
  });

  it('places the qualifiers instead of stopping at MANUAL_TIEBREAK_PENDING', async () => {
    const main = await kit.prisma.draw.findUniqueOrThrow({ where: { id: xdMainId } });
    const placed = await api.post(`/draws/${xdMainId}/place-group-qualifiers`, { expectedVersion: main.version });
    expect(placed.status, JSON.stringify(placed.body)).toBe(200);
    const positions = await kit.prisma.bracketPosition.findMany({ where: { drawId: xdMainId } });
    const qualified = (await kit.prisma.groupStanding.findMany({ where: { groupId: { in: [groupA.id, groupB.id] }, qualified: true } })).map((r) => r.entryId);
    expect(new Set(positions.map((p) => p.entryId))).toEqual(new Set(qualified));
  });
});
