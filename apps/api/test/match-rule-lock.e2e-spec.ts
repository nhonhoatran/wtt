import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';

const API = '/api/v1/admin';
const LOCKED_FIELD = 'Đã khóa vì nội dung đã có bốc thăm';

describe('match rule lock once a draw exists (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let fx: Fixtures;
  let subId: string;
  let defaultFormatId: string;
  let defaultRuleId: string;
  let formatIds: string[] = [];
  let ruleIds: string[] = [];
  let listIds: string[] = [];
  const tag = randomUUID().slice(0, 6).toUpperCase();

  const patchSub = (body: object, id = subId) => kit.write('patch', `${API}/events/${fx.eventId}/sub-events/${id}`, admin, body);
  const patchCatalog = (path: string, body: object) => kit.write('patch', `${API}/${path}`, admin, body);
  const row = () => kit.prisma.subEvent.findUniqueOrThrow({ where: { id: subId } });
  const draw = (status: 'DRAFT' | 'PUBLISHED', extra: object = {}) =>
    kit.prisma.draw.create({ data: { subEventId: subId, kind: 'MAIN', status, randomSeed: `s-${tag}`, size: 4, ...extra } });

  async function newFormat(name: string) {
    const res = await kit.write('post', `${API}/match-formats`, admin, { name: `Lock ${tag} ${name}`, bestOf: 3, pointsPerGame: 11, winBy: 2, estimatedMinutes: 20 }).expect(201);
    formatIds.push(res.body.data.id);
    return res.body.data as { id: string; rulesLocked: boolean };
  }

  async function newRule(name: string, extra: object = {}) {
    const body = { name: `Lock ${tag} ${name}`, pointsWin: 2, pointsLoss: 1, pointsWalkoverLoss: 0, pointsUnfinishedLoss: 0, unfinishedMatchScoring: 'COUNT_PLAYED_ONLY', tiebreakers: ['HEAD_TO_HEAD_POINTS', 'GAME_RATIO'], ...extra };
    const res = await kit.write('post', `${API}/group-scoring-rules`, admin, body).expect(201);
    ruleIds.push(res.body.data.id);
    return res.body.data as { id: string; rulesLocked: boolean };
  }

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    defaultFormatId = (await kit.prisma.matchFormat.findFirstOrThrow({ where: { isDefault: true } })).id;
    defaultRuleId = (await kit.prisma.groupScoringRule.findFirstOrThrow({ where: { isDefault: true } })).id;
  });

  beforeEach(async () => {
    fx = await createEventFixtures(kit, admin, ['MS']);
    subId = fx.subEvents.MS!;
    formatIds = [];
    ruleIds = [];
    listIds = [];
  });

  afterEach(async () => {
    const draws = await kit.prisma.draw.findMany({ where: { subEventId: subId }, select: { id: true } });
    await kit.prisma.round.deleteMany({ where: { drawId: { in: draws.map((item) => item.id) } } });
    await kit.prisma.draw.deleteMany({ where: { subEventId: subId } });
    await cleanupFixtures(kit, fx);
    await kit.prisma.rankingList.deleteMany({ where: { id: { in: listIds } } });
    await kit.prisma.matchFormat.deleteMany({ where: { id: { in: formatIds } } });
    await kit.prisma.groupScoringRule.deleteMany({ where: { id: { in: ruleIds } } });
  });

  afterAll(async () => {
    await kit?.close();
  });

  it('1. edits rule fields freely while no draw exists', async () => {
    const other = await newFormat('free');
    await patchSub({ format: 'GROUP_KNOCKOUT' }).expect(200);
    await patchSub({ matchFormatId: other.id, hasQualifying: false }).expect(200);
    expect(await row()).toMatchObject({ format: 'GROUP_KNOCKOUT', matchFormatId: other.id, hasQualifying: false });
  });

  it('2. refuses rule changes with only a DRAFT draw, names the Xóa bản nháp button, and writes nothing from a mixed body', async () => {
    const created = await draw('DRAFT');
    const other = await newFormat('draft');
    const res = await patchSub({ matchFormatId: other.id }).expect(409);
    expect(res.body.error).toMatchObject({ code: 'SUB_EVENT_HAS_DRAFT_DRAW', fields: { matchFormatId: LOCKED_FIELD } });
    expect(res.body.error.message).toContain('Xóa bản nháp');
    const before = await row();
    expect(before.matchFormatId).toBe(defaultFormatId);
    expect((await patchSub({ hasQualifying: !before.hasQualifying }).expect(409)).body.error.fields).toHaveProperty('hasQualifying');
    await patchSub({ name: `Mixed ${tag}`, matchFormatId: other.id }).expect(409);
    expect(await row()).toMatchObject({ name: null, matchFormatId: defaultFormatId, hasQualifying: before.hasQualifying });
    // Deleting the draft through the API unlocks the sub-event.
    await kit.write('delete', `${API}/draws/${created.id}?expectedVersion=${created.version}`, admin).expect(200);
    await patchSub({ matchFormatId: other.id }).expect(200);
  });

  it('3. refuses rule changes with a PUBLISHED draw, including clearing to default', async () => {
    await patchSub({ format: 'GROUP_KNOCKOUT', groupScoringRuleId: defaultRuleId }).expect(200);
    await draw('PUBLISHED');
    const res = await patchSub({ format: 'KNOCKOUT' }).expect(409);
    expect(res.body.error).toMatchObject({ code: 'SUB_EVENT_RULES_LOCKED', fields: { format: LOCKED_FIELD } });
    expect((await row()).groupScoringRuleId).toBe(defaultRuleId);
    expect((await patchSub({ matchFormatId: null }).expect(409)).body.error.code).toBe('SUB_EVENT_RULES_LOCKED');
  });

  it('4. saves the modal full body with unchanged rules, other fields changed and a real ranking list', async () => {
    const discipline = await kit.prisma.discipline.findFirstOrThrow({ where: { code: 'MS' } });
    const list = await kit.prisma.rankingList.create({
      data: { code: `RL-${tag}`, name: `Ranking ${tag}`, competitorKind: discipline.competitorKind, genderRule: discipline.genderRule, validityDays: 365 },
    });
    listIds.push(list.id);
    await draw('PUBLISHED');
    const current = await row();
    const res = await patchSub({
      name: `Renamed ${tag}`,
      nameEn: null,
      format: current.format,
      matchFormatId: current.matchFormatId,
      groupScoringRuleId: current.groupScoringRuleId,
      hasQualifying: current.hasQualifying,
      maxEntries: 17,
      rankingListId: list.id,
    }).expect(200);
    expect(res.body.data).toMatchObject({ name: `Renamed ${tag}`, maxEntries: 17, rankingList: { id: list.id } });
  });

  it('5. keeps a null rule on a legacy GROUP_KNOCKOUT row when saving other fields', async () => {
    await kit.prisma.subEvent.update({ where: { id: subId }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: null } });
    await draw('PUBLISHED');
    await patchSub({ name: `Legacy ${tag}` }).expect(200);
    expect((await row()).groupScoringRuleId).toBeNull();
  });

  it('6. locks match format numbers while a drawn sub-event uses it, but not other fields', async () => {
    const format = await newFormat('used');
    await kit.prisma.subEvent.update({ where: { id: subId }, data: { matchFormatId: format.id } });
    await draw('PUBLISHED');
    const res = await patchCatalog(`match-formats/${format.id}`, { bestOf: 5 }).expect(409);
    expect(res.body.error).toMatchObject({ code: 'MATCH_FORMAT_LOCKED' });
    expect(res.body.error.fields).toHaveProperty('bestOf');
    const body = { name: `Lock ${tag} used renamed`, nameEn: null, bestOf: 3, pointsPerGame: 11, winBy: 2, estimatedMinutes: 35, isActive: true };
    expect((await patchCatalog(`match-formats/${format.id}`, body).expect(200)).body.data).toMatchObject({ estimatedMinutes: 35, bestOf: 3, rulesLocked: true });
    expect((await kit.get(`${API}/match-formats/${format.id}`, admin).expect(200)).body.data.rulesLocked).toBe(true);
  });

  it('7. a round override or a Draw.matchFormatId locks a format and blocks its delete; an undrawn sub-event does not', async () => {
    const drawRow = await draw('DRAFT');
    const roundFormat = await newFormat('round');
    const round = await kit.prisma.round.create({ data: { drawId: drawRow.id, scopeKey: `S-${tag}`, number: 1, code: 'SF' } });
    await kit.write('patch', `${API}/rounds/${round.id}`, admin, { matchFormatId: roundFormat.id, expectedVersion: drawRow.version }).expect(200);
    expect((await patchCatalog(`match-formats/${roundFormat.id}`, { bestOf: 5 }).expect(409)).body.error.code).toBe('MATCH_FORMAT_LOCKED');
    const removed = await kit.write('delete', `${API}/match-formats/${roundFormat.id}`, admin).expect(409);
    expect(removed.body.error).toMatchObject({ code: 'IN_USE', dependants: { rounds: 1 } });

    const drawFormat = await newFormat('draw');
    await kit.prisma.draw.update({ where: { id: drawRow.id }, data: { matchFormatId: drawFormat.id } });
    expect((await patchCatalog(`match-formats/${drawFormat.id}`, { winBy: 1 }).expect(409)).body.error.code).toBe('MATCH_FORMAT_LOCKED');
    expect((await kit.write('delete', `${API}/match-formats/${drawFormat.id}`, admin).expect(409)).body.error.dependants).toMatchObject({ draws: 1 });

    const undrawn = await newFormat('undrawn');
    await kit.prisma.round.deleteMany({ where: { drawId: drawRow.id } });
    await kit.prisma.draw.deleteMany({ where: { subEventId: subId } });
    await patchSub({ matchFormatId: undrawn.id }).expect(200);
    await patchCatalog(`match-formats/${undrawn.id}`, { bestOf: 5 }).expect(200);
  });

  it('8. exposes rulesLocked on list and get of both catalogs', async () => {
    await draw('PUBLISHED');
    const free = await newFormat('free');
    expect((await kit.get(`${API}/match-formats/${defaultFormatId}`, admin).expect(200)).body.data.rulesLocked).toBe(true);
    expect((await kit.get(`${API}/match-formats/${free.id}`, admin).expect(200)).body.data.rulesLocked).toBe(false);
    const list = (await kit.get(`${API}/match-formats?q=${encodeURIComponent(`Lock ${tag}`)}&pageSize=50`, admin).expect(200)).body.data as { id: string; rulesLocked: boolean }[];
    expect(list.find((item) => item.id === free.id)?.rulesLocked).toBe(false);
    const rule = await newRule('flag');
    const ruleList = (await kit.get(`${API}/group-scoring-rules?q=${encodeURIComponent(`Lock ${tag}`)}&pageSize=50`, admin).expect(200)).body.data as { id: string; rulesLocked: boolean }[];
    expect(ruleList.find((item) => item.id === rule.id)?.rulesLocked).toBe(false);
  });

  it('9. locks scoring rule numbers and tiebreakers in use, but allows name and the first withdrawal policy', async () => {
    const rule = await newRule('used');
    await kit.prisma.subEvent.update({ where: { id: subId }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: rule.id } });
    await draw('PUBLISHED');
    const res = await patchCatalog(`group-scoring-rules/${rule.id}`, { pointsWin: 3 }).expect(409);
    expect(res.body.error).toMatchObject({ code: 'GROUP_SCORING_RULE_LOCKED' });
    expect(res.body.error.fields).toHaveProperty('pointsWin');
    expect((await patchCatalog(`group-scoring-rules/${rule.id}`, { tiebreakers: ['GAME_RATIO', 'HEAD_TO_HEAD_POINTS'] }).expect(409)).body.error.fields).toHaveProperty('tiebreakers');
    await patchCatalog(`group-scoring-rules/${rule.id}`, { withdrawalPolicy: 'KEEP_PLAYED_RESULTS' }).expect(200);
    expect((await patchCatalog(`group-scoring-rules/${rule.id}`, { withdrawalPolicy: 'VOID_ALL_RESULTS' }).expect(409)).body.error.fields).toHaveProperty('withdrawalPolicy');
    const renamed = await patchCatalog(`group-scoring-rules/${rule.id}`, { name: `Lock ${tag} used renamed`, pointsWin: 2 }).expect(200);
    expect(renamed.body.data).toMatchObject({ rulesLocked: true, name: `Lock ${tag} used renamed` });
    expect((await kit.get(`${API}/group-scoring-rules/${rule.id}`, admin).expect(200)).body.data.rulesLocked).toBe(true);
    expect(defaultRuleId).toBeTruthy();
  });
});
