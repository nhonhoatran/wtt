import { groupLayoutIssues, halfOf, knockoutUnitCost, type BracketPositionData } from '@kamito/competition-engine';
import type { BracketPosition } from '@kamito/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { BestPlacedKit, ladder } from './support/best-placed-kit.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { createScoringRule } from './support/group-test-helpers.js';
import { cleanupUnits, createUnit, unitWorld } from './support/unit-fixtures.js';

const refKey = (p: BracketPosition) => JSON.stringify(p.sourceRef);
const asData = (rows: BracketPosition[]) => rows.map((r) => ({ ...r, entryId: r.entryId ?? undefined, sourceRef: r.sourceRef ?? undefined }) as BracketPositionData);

describe('knockout seed pins, unit separation and bye balance (real Postgres)', () => {
  let kit: AuthTestKit;
  let adminCookie: string;
  let fx: Fixtures;
  let players: DrawFixtureKit;
  let ruleId: string;
  let groupKit: BestPlacedKit;
  const world = unitWorld();
  const units: { id: string }[] = [];
  const ms: string[] = [];

  const sub = (code: string) => fx.subEvents[code]!;
  const post = (path: string, body: object = {}) => kit.write('post', `${API}${path}`, adminCookie, body);
  const generate = (code: string, body: object) => post(`/sub-events/${sub(code)}/draws`, body);
  const setUnit = (id: string, unitId: string | null) => kit.prisma.entry.update({ where: { id }, data: { unitId } });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    fx = await createEventFixtures(kit, adminCookie, ['MS', 'WS', 'MD', 'WD', 'XD']);
    players = new DrawFixtureKit(kit, adminCookie, fx);
    ruleId = (await createScoringRule(kit, fx.tag, null)).id;
    groupKit = new BestPlacedKit(kit, adminCookie, fx, players, ruleId);
    for (const label of ['A', 'B', 'C', 'D']) units.push(await createUnit(kit, adminCookie, world, label));
    ms.push(...(await players.addEntries(sub('MS'), 0, 12, { seeds: 4 })));
    for (const [i, id] of ms.entries()) await setUnit(id, units[i % 3]!.id);
    await players.addEntries(sub('WS'), 12, 16, { seeds: 4 });
    await kit.prisma.subEvent.update({ where: { id: sub('WS') }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: ruleId } });
    await kit.prisma.subEvent.update({ where: { id: sub('MD') }, data: { hasQualifying: true } });
    await players.addEntries(sub('MD'), 28, 8, { stage: 'QUALIFYING' });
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

  it('switch off: place-group-qualifiers fills every placeholder where it stands and audits no unit exchanges', async () => {
    const { mainId, groups } = await groupKit.setup('XD', { entries: 16, groupCount: 4, advance: 2, best: 0 });
    const before = await groupKit.positions(mainId);
    for (const group of groups) await groupKit.playGroup(group, ladder(false));
    const placed = await groupKit.place(mainId);
    expect(placed.status, JSON.stringify(placed.body)).toBe(200);

    const after = await groupKit.positions(mainId);
    expect(after.map(refKey)).toEqual(before.map(refKey));
    const audit = await groupKit.placementAudit(mainId);
    const record = audit.after as { places: Record<string, string>; unitExchanges?: unknown };
    expect(record).not.toHaveProperty('unitExchanges');
    for (const slot of after.filter((p) => p.sourceRef)) {
      const ref = slot.sourceRef as { group: string; place: number };
      expect(slot.entryId).toBe(record.places[`${ref.group}:${ref.place}`]);
    }
  }, 180_000);

  it('MAIN: pins, unit separation and bye balance are stored, echoed, audited and honoured', async () => {
    const body = { kind: 'MAIN', seedCount: 4, pins: [{ entryId: ms[2], position: 9 }], separateByUnit: true, balanceByesByHalf: true };
    const preview = await post(`/sub-events/${sub('MS')}/draws/preview`, body).expect(200);
    expect(preview.body.data.params).toMatchObject({ pins: body.pins, separateByUnit: true, balanceByesByHalf: true });
    expect(preview.body.warnings).toBeUndefined();

    const res = await generate('MS', body).expect(201);
    expect(res.body.data).toMatchObject({ pins: body.pins, separateByUnit: true, balanceByesByHalf: true, unitCost: expect.any(Number) });
    const row = await kit.prisma.draw.findUniqueOrThrow({ where: { id: res.body.data.id }, include: { positions: { orderBy: { position: 'asc' } } } });
    expect(row).toMatchObject({ pins: body.pins, separateByUnit: true, balanceByesByHalf: true });
    expect(row.positions.find((p) => p.entryId === ms[2])?.position).toBe(9);
    const byes = row.positions.filter((p) => p.source === 'BYE');
    const top = byes.filter((p) => halfOf(p.position, 16) === 1).length;
    expect(Math.abs(top - (byes.length - top))).toBeLessThanOrEqual(1);
    const unitOf = new Map((await kit.prisma.entry.findMany({ where: { id: { in: ms } } })).map((e) => [e.id, e.unitId]));
    expect(knockoutUnitCost(asData(row.positions), 16, (id) => unitOf.get(id)).firstRoundPairs).toBe(0);

    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: row.id, action: 'draw.generate' } });
    const after = audit.after as { params: object; effective: object; unitCost: number };
    expect(after.params).toMatchObject({ pins: body.pins, separateByUnit: true, balanceByesByHalf: true });
    expect(after.effective).toMatchObject({ pins: body.pins });
    expect(after.unitCost).toBe(res.body.data.unitCost);
    const read = await kit.get(`${API}/draws/${row.id}/bracket`, adminCookie).expect(200);
    expect(read.body.data).toMatchObject({ pins: body.pins, balanceByesByHalf: true });
  });

  it('MAIN: a same-unit first-round pair that cannot be avoided warns UNIT_SEPARATION_FIRST_ROUND, not the group code', async () => {
    const draft = await kit.prisma.draw.findUniqueOrThrow({ where: { subEventId_kind: { subEventId: sub('MS'), kind: 'MAIN' } } });
    try {
      for (const id of ms) await setUnit(id, units[0]!.id);
      const res = await generate('MS', { kind: 'MAIN', seedCount: 4, separateByUnit: true, expectedVersion: draft.version }).expect(201);
      expect(res.body.data.unitFirstRoundPairs).toBeGreaterThan(0);
      expect(res.body.warnings).toEqual(['UNIT_SEPARATION_FIRST_ROUND']);
      const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: res.body.data.id, action: 'draw.generate' }, orderBy: { createdAt: 'desc' } });
      expect((audit.after as { warnings: string[] }).warnings).toEqual(['UNIT_SEPARATION_FIRST_ROUND']);
    } finally {
      for (const [i, id] of ms.entries()) await setUnit(id, units[i % 3]!.id);
    }
  });

  it('MAIN: an off-pattern pin warns; bad pins answer 422 INVALID_PIN with per-pin fields; swap and publish still work', async () => {
    const draft = await kit.prisma.draw.findUniqueOrThrow({ where: { subEventId_kind: { subEventId: sub('MS'), kind: 'MAIN' } } });
    const bad = await generate('MS', { kind: 'MAIN', seedCount: 4, pins: [{ entryId: ms[8], position: 2 }, { entryId: ms[1], position: 17 }], expectedVersion: draft.version }).expect(422);
    expect(bad.body.error).toMatchObject({ code: 'INVALID_PIN', fields: { 'pins.0': 'Chỉ ghim được hạt giống', 'pins.1': 'Vị trí ngoài nhánh (1–16)' } });

    const res = await generate('MS', { kind: 'MAIN', seedCount: 4, pins: [{ entryId: ms[2], position: 5 }], expectedVersion: draft.version }).expect(201);
    expect(res.body.warnings).toEqual(['PIN_OFF_PATTERN']);
    expect(res.body.data).toMatchObject({ separateByUnit: false, balanceByesByHalf: false });
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: res.body.data.id, action: 'draw.generate' }, orderBy: { createdAt: 'desc' } });
    expect((audit.after as { warnings: string[] }).warnings).toEqual(['PIN_OFF_PATTERN']);

    const rows = await kit.prisma.bracketPosition.findMany({ where: { drawId: res.body.data.id, source: 'ENTRY' }, orderBy: { position: 'asc' } });
    const swapped = await post(`/draws/${res.body.data.id}/swap`, { positionA: rows[0]!.id, positionB: rows[1]!.id, expectedVersion: res.body.data.version }).expect(200);
    await post(`/draws/${res.body.data.id}/publish`, { expectedVersion: swapped.body.data.version }).expect(200);
  });

  it('GROUP: pins need SNAKE; a pin outside the tier warns and is honoured', async () => {
    const seeds = await kit.prisma.entry.findMany({ where: { subEventId: sub('WS'), seed: { not: null } }, orderBy: { seed: 'asc' } });
    const pins = [{ entryId: seeds[2]!.id, group: 'A' }];
    const pot = await generate('WS', { kind: 'GROUP', groupCount: 4, advancePerGroup: 2, pins }).expect(422);
    expect(pot.body.error).toMatchObject({ code: 'PINS_REQUIRE_SNAKE', message: 'Ghim vào bảng chỉ dùng với cách xếp Rắn (ITTF).' });

    const res = await generate('WS', { kind: 'GROUP', groupCount: 4, advancePerGroup: 2, groupSeedingMode: 'SNAKE', pins }).expect(201);
    expect(res.body.warnings).toEqual(['PIN_OUTSIDE_TIER']);
    expect(res.body.data).toMatchObject({ pins, groupSeedingMode: 'SNAKE' });
    const groupA = await kit.prisma.group.findFirstOrThrow({ where: { drawId: res.body.data.id, code: 'A' }, include: { members: true } });
    expect(groupA.members.map((m) => m.entryId)).toContain(seeds[2]!.id);
  });

  it('QUALIFYING refuses pins and ignores the unit and BYE switches', async () => {
    const entry = (await kit.prisma.entry.findFirstOrThrow({ where: { subEventId: sub('MD') } })).id;
    const refused = await post(`/sub-events/${sub('MD')}/draws/preview`, { kind: 'QUALIFYING', qualifierCount: 2, pins: [{ entryId: entry, position: 1 }] }).expect(422);
    expect(refused.body.error).toMatchObject({ code: 'PINS_NOT_SUPPORTED', message: 'Nhánh này không ghim hạt giống được.' });
    const res = await generate('MD', { kind: 'QUALIFYING', qualifierCount: 2, separateByUnit: true, balanceByesByHalf: true }).expect(201);
    expect(res.body.data).toMatchObject({ pins: null, separateByUnit: false, balanceByesByHalf: false });
  });

  it('group-fed MAIN with the switch: placement swaps same-place slots, keeps the layout and audits unitExchanges', async () => {
    await kit.prisma.subEvent.update({ where: { id: sub('WD') }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: ruleId } });
    await players.addEntries(sub('WD'), 40, 16);
    const group = await generate('WD', { kind: 'GROUP', groupCount: 4, advancePerGroup: 2 }).expect(201);
    await post(`/draws/${group.body.data.id}/publish`, { expectedVersion: group.body.data.version }).expect(200);
    const pinned = await generate('WD', { kind: 'MAIN', pins: [{ entryId: group.body.data.id, position: 1 }] }).expect(422);
    expect(pinned.body.error.code).toBe('PINS_NOT_SUPPORTED');
    const main = await generate('WD', { kind: 'MAIN', separateByUnit: true, balanceByesByHalf: true }).expect(201);
    expect(main.body.data).toMatchObject({ separateByUnit: true, balanceByesByHalf: false, pins: null });
    await post(`/draws/${main.body.data.id}/publish`, { expectedVersion: main.body.data.version }).expect(200);

    // Slot 1 of each group wins it, slot 2 is runner-up (ladder). Give both sides of every first-round match one unit.
    const rows = await kit.prisma.group.findMany({ where: { drawId: group.body.data.id }, orderBy: { order: 'asc' }, include: { members: true } });
    const holder = (code: string, place: number) => rows.find((g) => g.code === code)!.members.find((m) => m.slot === place)!.entryId;
    const before = await groupKit.positions(main.body.data.id);
    for (const p of before) {
      const ref = p.sourceRef as { group: string; place: number };
      await setUnit(holder(ref.group, ref.place), units[Math.ceil(p.position / 2) - 1]!.id);
    }
    for (const g of rows) await groupKit.playGroup({ id: g.id, code: g.code, size: g.members.length, slotOf: new Map(g.members.map((m) => [m.entryId, m.slot])) }, ladder(false));
    const placed = await groupKit.place(main.body.data.id);
    expect(placed.status, JSON.stringify(placed.body)).toBe(200);

    const after = await groupKit.positions(main.body.data.id);
    const audit = (await groupKit.placementAudit(main.body.data.id)).after as { unitExchanges: { from: number; to: number }[] };
    expect(audit.unitExchanges.length).toBeGreaterThan(0);
    const codes = rows.map((g) => g.code);
    const [was, now] = [groupLayoutIssues(asData(before), 8, codes), groupLayoutIssues(asData(after), 8, codes)];
    for (const key of ['seeding', 'halves', 'firstRound', 'quarters'] as const) expect(now[key]).toBeLessThanOrEqual(was[key]);
    for (const p of after.filter((x) => (x.sourceRef as { place: number }).place === 1)) expect(refKey(p)).toBe(refKey(before[p.position - 1]!));
    const unitOf = new Map((await kit.prisma.entry.findMany({ where: { subEventId: sub('WD') } })).map((e) => [e.id, e.unitId]));
    expect(knockoutUnitCost(asData(after), 8, (id) => unitOf.get(id)).firstRoundPairs).toBeLessThan(4);
  }, 180_000);
});
