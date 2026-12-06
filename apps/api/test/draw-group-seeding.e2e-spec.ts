import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { createScoringRule } from './support/group-test-helpers.js';
import { cleanupUnits, createUnit, unitWorld } from './support/unit-fixtures.js';

describe('group draw seeding mode and unit separation (real Postgres)', () => {
  let kit: AuthTestKit;
  let adminCookie: string;
  let fx: Fixtures;
  let players: DrawFixtureKit;
  let ruleId: string;
  const world = unitWorld();
  const units: { id: string; code: string; name: string }[] = [];

  const sub = (code: string) => fx.subEvents[code]!;
  const post = (path: string, body: object = {}) => kit.write('post', `${API}${path}`, adminCookie, body);
  const preview = (code: string, body: object) => post(`/sub-events/${sub(code)}/draws/preview`, body);
  const generate = (code: string, body: object) => post(`/sub-events/${sub(code)}/draws`, body);
  const setUnits = async (entryIds: string[], unitOf: (index: number) => string | null) => {
    for (const [index, id] of entryIds.entries()) await kit.prisma.entry.update({ where: { id }, data: { unitId: unitOf(index) } });
  };

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    fx = await createEventFixtures(kit, adminCookie, ['MS', 'WS', 'MD', 'WD']);
    players = new DrawFixtureKit(kit, adminCookie, fx);
    ruleId = (await createScoringRule(kit, fx.tag, null)).id;
    await kit.prisma.subEvent.updateMany({ where: { id: { in: [sub('MS'), sub('WS'), sub('WD')] } }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: ruleId } });
    await kit.prisma.subEvent.update({ where: { id: sub('MD') }, data: { hasQualifying: true } });
    for (const label of ['A', 'B', 'C', 'D']) units.push(await createUnit(kit, adminCookie, world, label));
    const ms = await players.addEntries(sub('MS'), 0, 12, { seeds: 3 });
    await setUnits(ms, (i) => units[i % 4]!.id); // 4 units x 3 entries
    const ws = await players.addEntries(sub('WS'), 12, 12);
    await setUnits(ws, (i) => (i < 5 ? units[0]!.id : null)); // 5 of one unit, 4 groups
    await players.addEntries(sub('MD'), 24, 8);
    const wd = await players.addEntries(sub('WD'), 32, 12, { seeds: 3 });
    await setUnits(wd, (i) => units[i % 4]!.id);
  }, 240_000);

  afterAll(async () => {
    if (kit) {
      await cleanupDraws(kit, Object.values(fx?.subEvents ?? {}), fx?.eventId);
      await kit.prisma.entry.updateMany({ where: { subEventId: { in: Object.values(fx?.subEvents ?? {}) } }, data: { unitId: null } });
      await cleanupFixtures(kit, fx);
      await cleanupUnits(kit, world);
      await kit.prisma.groupScoringRule.deleteMany({ where: { id: ruleId } });
      await kit.close();
    }
  }, 60_000);

  it('previews the defaults and the unit outlook; MAIN and QUALIFYING echo a null mode', async () => {
    const res = await preview('MS', { kind: 'GROUP', groupCount: 3, advancePerGroup: 2 }).expect(200);
    expect(res.body.data.params).toMatchObject({ groupSeedingMode: 'POT_ORDER', separateByUnit: false });
    expect(res.body.data.unitOutlook).toEqual({ total: 12, withUnit: 12, floor: 0, crowded: [] });

    const crowded = await preview('WS', { kind: 'GROUP', groupCount: 4, advancePerGroup: 2, separateByUnit: true }).expect(200);
    expect(crowded.body.data.params).toMatchObject({ separateByUnit: true });
    expect(crowded.body.data.unitOutlook).toMatchObject({ total: 12, withUnit: 5, floor: 1, crowded: [{ code: units[0]!.code, name: units[0]!.name, count: 5 }] });

    const main = await preview('MD', { kind: 'MAIN' }).expect(200);
    expect(main.body.data.params).toMatchObject({ groupSeedingMode: null, separateByUnit: false });
    expect(main.body.data.unitOutlook).toBeUndefined();
    const qualifying = await preview('MD', { kind: 'QUALIFYING', qualifierCount: 2 }).expect(200);
    expect(qualifying.body.data.params).toMatchObject({ groupSeedingMode: null });
    await preview('MS', { kind: 'GROUP', groupCount: 3, groupSeedingMode: 'BOGUS' }).expect(422);
  });

  it('SNAKE + separate: 4 units x 3 entries in 3 groups -> 0 collisions, flags stored, audited and in the summary', async () => {
    const res = await generate('MS', { kind: 'GROUP', groupCount: 3, advancePerGroup: 2, groupSeedingMode: 'SNAKE', separateByUnit: true }).expect(201);
    expect(res.body.warnings).toBeUndefined();
    expect(res.body.data).toMatchObject({ groupSeedingMode: 'SNAKE', separateByUnit: true, unitCollisions: 0 });
    const row = await kit.prisma.draw.findUniqueOrThrow({ where: { id: res.body.data.id }, include: { groups: { include: { members: true }, orderBy: { order: 'asc' } } } });
    expect(row).toMatchObject({ groupSeedingMode: 'SNAKE', separateByUnit: true });
    const entries = await kit.prisma.entry.findMany({ where: { subEventId: sub('MS') }, select: { id: true, seed: true, unitId: true } });
    const unitOf = new Map(entries.map((e) => [e.id, e.unitId]));
    for (const group of row.groups) {
      const perUnit = group.members.map((m) => unitOf.get(m.entryId));
      expect(new Set(perUnit).size).toBe(perUnit.length);
    }
    const seedOne = entries.find((e) => e.seed === 1)!.id;
    expect(row.groups[0]!.members.find((m) => m.entryId === seedOne)?.slot).toBe(1);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: row.id, action: 'draw.generate' } });
    const after = audit.after as { unitCollisions: number; params: { groupSeedingMode: string; separateByUnit: boolean } };
    expect(after.unitCollisions).toBe(0);
    expect(after.params).toMatchObject({ groupSeedingMode: 'SNAKE', separateByUnit: true });

    const read = await kit.get(`${API}/draws/${row.id}/groups`, adminCookie).expect(200);
    expect(read.body.data).toMatchObject({ groupSeedingMode: 'SNAKE', separateByUnit: true });
    const member = read.body.data.groups[0].members[0].entry;
    expect(member.unit).toEqual({ id: expect.any(String), code: expect.stringContaining('-'), name: expect.stringContaining('Đơn vị') });
  });

  it('publishing and swapping members still work on a SNAKE draw', async () => {
    const draw = await kit.prisma.draw.findUniqueOrThrow({ where: { subEventId_kind: { subEventId: sub('MS'), kind: 'GROUP' } }, include: { groups: { include: { members: true }, orderBy: { order: 'asc' } } } });
    const a = draw.groups[0]!.members[1]!;
    const b = draw.groups[1]!.members[1]!;
    const swapped = await post(`/draws/${draw.id}/swap-group-members`, { entryA: a.entryId, entryB: b.entryId, expectedVersion: draw.version }).expect(200);
    await post(`/draws/${draw.id}/publish`, { expectedVersion: swapped.body.data.version }).expect(200);
  });

  it('5 entries of one unit in 4 groups -> UNIT_SEPARATION_RELAXED warning and audit unitCollisions 1', async () => {
    const res = await generate('WS', { kind: 'GROUP', groupCount: 4, advancePerGroup: 1, groupSeedingMode: 'SNAKE', separateByUnit: true }).expect(201);
    expect(res.body.warnings).toEqual(['UNIT_SEPARATION_RELAXED']);
    expect(res.body.data).toMatchObject({ unitCollisions: 1, unitCollisionFloor: 1 });
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: res.body.data.id, action: 'draw.generate' } });
    expect((audit.after as { unitCollisions: number }).unitCollisions).toBe(1);
  });

  it('POT_ORDER + separate (no mode) reaches 0 collisions on 4 units x 3 entries in 3 groups, every redraw', async () => {
    let version: number | undefined;
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = await generate('WD', { kind: 'GROUP', groupCount: 3, advancePerGroup: 2, separateByUnit: true, ...(version !== undefined && { expectedVersion: version }) }).expect(201);
      expect(res.body.warnings).toBeUndefined();
      expect(res.body.data).toMatchObject({ groupSeedingMode: 'POT_ORDER', separateByUnit: true, unitCollisions: 0, unitCollisionFloor: 0 });
      version = res.body.data.version as number;
    }
  });

  it('SNAKE, G=3: seeds 3 and 4 of one unit share group C by the snake -> UNIT_SEPARATION_INCOMPLETE (collisions above floor 0)', async () => {
    const entries = await kit.prisma.entry.findMany({ where: { subEventId: sub('WD') }, orderBy: { id: 'asc' }, select: { id: true } });
    const byUnit = await kit.prisma.entry.findMany({ where: { id: { in: entries.map((e) => e.id) }, unitId: units[0]!.id }, select: { id: true } });
    const [x, y] = byUnit.map((e) => e.id);
    const others = entries.map((e) => e.id).filter((id) => id !== x && id !== y);
    await kit.prisma.entry.updateMany({ where: { id: { in: entries.map((e) => e.id) } }, data: { seed: null } });
    for (const [rank, id] of [[1, others[0]!], [2, others[1]!], [3, x!], [4, y!]] as const) await kit.prisma.entry.update({ where: { id }, data: { seed: rank } });
    const draft = await kit.prisma.draw.findUniqueOrThrow({ where: { subEventId_kind: { subEventId: sub('WD'), kind: 'GROUP' } } });
    const res = await generate('WD', { kind: 'GROUP', groupCount: 3, advancePerGroup: 2, groupSeedingMode: 'SNAKE', separateByUnit: true, expectedVersion: draft.version }).expect(201);
    expect(res.body.warnings).toEqual(['UNIT_SEPARATION_INCOMPLETE']);
    expect(res.body.data.unitCollisionFloor).toBe(0);
    expect(res.body.data.unitCollisions).toBeGreaterThanOrEqual(1);
  });

  it('omitted flags keep the original draw: POT_ORDER, no separation, no warning', async () => {
    const res = await generate('WS', { kind: 'GROUP', groupCount: 4, advancePerGroup: 1, expectedVersion: 0 }).expect(201);
    expect(res.body.warnings).toBeUndefined();
    expect(res.body.data).toMatchObject({ groupSeedingMode: 'POT_ORDER', separateByUnit: false });
    const row = await kit.prisma.draw.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(row).toMatchObject({ groupSeedingMode: 'POT_ORDER', separateByUnit: false });
  });
});
