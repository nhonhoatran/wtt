import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LocalObjectStorage } from '@kamito/shared/object-storage';
import { ENTRY_IMPORT_COLUMNS } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { buildXlsx, cleanupImportData, createImportEvent, loadImportProcessors, seedPlayer, storeJob, type ImportDeps, type ImportEventFixture, type WorkerImportModules } from './support/import-test-kit.js';
import { createClaim, createRegistration, openEventForRegistration, cleanupAccountLinks } from './support/online-registration-fixtures.js';
import { PublicAccountKit } from './support/public-account-kit.js';
import { cleanupTeamWorlds, createTeamPlayers, teamSubEvent, type TeamWorld } from './support/team-fixtures.js';
import { addStint, cleanupUnits, createUnit, unitWorld } from './support/unit-fixtures.js';

const ENV = { IMPORT_MAX_FILE_BYTES: 5 * 1024 * 1024, IMPORT_MAX_UNZIPPED_BYTES: 50 * 1024 * 1024, IMPORT_MAX_ROWS: 5000 };

describe('entry unit (real Postgres)', () => {
  let kit: PublicAccountKit;
  let admin: string;
  let fx: Fixtures;
  let teamWorld: TeamWorld;
  let importEvent: ImportEventFixture;
  let importDir: string;
  let storage: LocalObjectStorage;
  let worker: WorkerImportModules;
  let adminId: string;
  const world = unitWorld();
  const visitorIds: string[] = [];
  const prisma = () => kit.prisma;
  const AMBIGUOUS = 'ENTRY_UNIT_AMBIGUOUS';
  let importTag: string;

  const unit = (label: string) => createUnit(kit.admin, admin, world, label);
  const man = (label: string) => createPlayer(kit.admin, admin, fx, { fullName: `Nam ${label} ${fx.tag}`, gender: 'MALE' });
  const enter = (subEvent: 'MS' | 'MD', body: object) => kit.admin.write('post', `${API}/sub-events/${fx.subEvents[subEvent]}/entries`, admin, body);
  const entryUnit = async (id: string) => (await prisma().entry.findUniqueOrThrow({ where: { id }, select: { unitId: true } })).unitId;
  const deps = (): ImportDeps => ({ prisma: prisma(), storage, env: ENV });
  const runImport = async (rows: Parameters<typeof buildXlsx>[0], headers?: string[]) => {
    const id = await storeJob(prisma(), storage, { eventId: importEvent.eventId, createdById: adminId, bytes: await buildXlsx(rows, headers) });
    const status = await worker.validateImport(deps(), id);
    return { id, status };
  };
  const commit = async (id: string) => {
    await prisma().importJob.update({ where: { id }, data: { status: 'COMMITTING' } });
    return worker.commitImport(deps(), id);
  };

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    const user = await kit.admin.createUser({ role: 'ADMIN' });
    adminId = user.id;
    admin = await kit.admin.signIn(user);
    await kit.admin.write('post', '/api/v1/auth/step-up', admin, { password: user.password }).expect(200);
    fx = await createEventFixtures(kit.admin, admin, ['MS', 'MD']);
    await openEventForRegistration(prisma(), fx.eventId);
    teamWorld = await teamSubEvent(kit.admin, 'FIVE_SINGLES');
    importDir = await mkdtemp(path.join(tmpdir(), 'kamito-unit-import-'));
    storage = new LocalObjectStorage(importDir);
    worker = await loadImportProcessors();
    importTag = `IMP${fx.tag}`;
    importEvent = await createImportEvent(kit.admin, admin, importTag);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    const ids = (await prisma().registration.findMany({ where: { registrantId: { in: visitorIds } }, select: { id: true } })).map((row) => row.id);
    await cleanupAccountLinks(prisma(), { publicUserIds: visitorIds });
    await prisma().auditLog.deleteMany({ where: { entityId: { in: ids } } });
    await cleanupImportData(prisma(), [importEvent.eventId], importTag);
    await cleanupTeamWorlds(kit.admin, [teamWorld]);
    await cleanupFixtures(kit.admin, fx);
    await cleanupUnits(kit.admin, world);
    await kit.close();
    await rm(importDir, { recursive: true, force: true });
  }, 120_000);

  it('defaults a singles entry to the current unit and exposes it in the entry view', async () => {
    const u = await unit('S1');
    const p = await man('don');
    await addStint(kit.admin, admin, p.id, u.id, '2026-01-01');
    const res = await enter('MS', { playerIds: [p.id] }).expect(201);
    expect(res.body.data.unit).toMatchObject({ id: u.id, code: u.code });
    expect(res.body.warnings ?? []).toEqual([]);
    expect(await entryUnit(res.body.data.id)).toBe(u.id);
    const lookup = await kit.admin.get(`${API}/players/lookup?q=${p.code}`, admin).expect(200);
    expect(lookup.body.data[0].unit).toMatchObject({ id: u.id });
  });

  it('a player without a unit gives an entry without one and no warning; the entry is never refused', async () => {
    const p = await man('khong');
    const res = await enter('MS', { playerIds: [p.id] }).expect(201);
    expect(res.body.data.unit).toBeNull();
    expect(res.body.warnings ?? []).toEqual([]);
  });

  it('a pair takes the shared unit, or the only one it has; two units give none plus a warning', async () => {
    const [a, b] = [await unit('P1'), await unit('P2')];
    const [p1, p2, p3, p4, p5, p6] = [await man('p1'), await man('p2'), await man('p3'), await man('p4'), await man('p5'), await man('p6')];
    for (const p of [p1, p2]) await addStint(kit.admin, admin, p.id, a.id, '2026-01-01');
    await addStint(kit.admin, admin, p3.id, b.id, '2026-01-01');
    await addStint(kit.admin, admin, p5.id, a.id, '2026-01-01');
    await addStint(kit.admin, admin, p6.id, b.id, '2026-01-01');

    const same = await enter('MD', { playerIds: [p1.id, p2.id] }).expect(201);
    expect(await entryUnit(same.body.data.id)).toBe(a.id);
    const one = await enter('MD', { playerIds: [p3.id, p4.id] }).expect(201);
    expect(await entryUnit(one.body.data.id)).toBe(b.id);
    const mixed = await enter('MD', { playerIds: [p5.id, p6.id] }).expect(201);
    expect(mixed.body.data.unit).toBeNull();
    expect(mixed.body.warnings.some((w: string) => w.includes(AMBIGUOUS))).toBe(true);
    expect(await entryUnit(mixed.body.data.id)).toBeNull();
  });

  it('an explicit unitId wins over the default; null clears it; an inactive or unknown unit is 422', async () => {
    const [a, b, off] = [await unit('E1'), await unit('E2'), await unit('E3')];
    const [p, q, r] = [await man('e1'), await man('e2'), await man('e3')];
    await addStint(kit.admin, admin, p.id, a.id, '2026-01-01');
    await addStint(kit.admin, admin, q.id, a.id, '2026-01-01');
    const chosen = await enter('MS', { playerIds: [p.id], unitId: b.id }).expect(201);
    expect(await entryUnit(chosen.body.data.id)).toBe(b.id);
    const cleared = await enter('MS', { playerIds: [q.id], unitId: null }).expect(201);
    expect(cleared.body.data.unit).toBeNull();

    await kit.admin.write('patch', `${API}/units/${off.id}`, admin, { isActive: false }).expect(200);
    const inactive = await enter('MS', { playerIds: [r.id], unitId: off.id });
    expect(inactive.status).toBe(422);
    expect(inactive.body.error.code).toBe('UNIT_INACTIVE');
    const unknown = await enter('MS', { playerIds: [r.id], unitId: '00000000-0000-4000-8000-000000000000' });
    expect(unknown.body.error.code).toBe('UNIT_NOT_FOUND');
    expect(await prisma().entry.count({ where: { subEventId: fx.subEvents.MS!, competitor: { playerId: r.id } } })).toBe(0);
  });

  it('PATCH sets, changes and clears the unit with an entry.update audit; an inactive unit is refused', async () => {
    const [a, b, off] = [await unit('U1'), await unit('U2'), await unit('U3')];
    const p = await man('patch');
    const created = await enter('MS', { playerIds: [p.id] }).expect(201);
    const id = created.body.data.id as string;
    const set = await kit.admin.write('patch', `${API}/entries/${id}`, admin, { unitId: a.id }).expect(200);
    expect(set.body.data.unit).toMatchObject({ id: a.id });
    await kit.admin.write('patch', `${API}/entries/${id}`, admin, { unitId: b.id }).expect(200);
    await kit.admin.write('patch', `${API}/entries/${id}`, admin, { unitId: null }).expect(200);
    const audits = await prisma().auditLog.findMany({ where: { entityId: id, action: 'entry.update' }, orderBy: { createdAt: 'asc' } });
    expect(audits.map((row) => [(row.before as { unitId?: string | null }).unitId, (row.after as { unitId?: string | null }).unitId])).toEqual([
      [null, a.id],
      [a.id, b.id],
      [b.id, null],
    ]);
    await kit.admin.write('patch', `${API}/units/${off.id}`, admin, { isActive: false }).expect(200);
    const refused = await kit.admin.write('patch', `${API}/entries/${id}`, admin, { unitId: off.id });
    expect(refused.status).toBe(422);
    expect(refused.body.error.code).toBe('UNIT_INACTIVE');
  });

  it('a team entry stores the team unit as the entry unit, and renaming the unit later moves the snapshot', async () => {
    const [a, b] = [await unit('T1'), await unit('T2')];
    const url = `${API}/sub-events/${teamWorld.subEventId}/team-entries`;
    const created = await kit.admin.write('post', url, admin, { name: `Đội ${teamWorld.tag} 1`, unitId: a.id }).expect(201);
    expect(created.body.data.unit).toMatchObject({ id: a.id });
    expect(created.body.data.team.unit).toMatchObject({ id: a.id });
    expect(await prisma().team.findUniqueOrThrow({ where: { id: created.body.data.team.id } }).then((t) => t.unitId)).toBe(a.id);

    const moved = await kit.admin.write('patch', `${API}/entries/${created.body.data.id}/team`, admin, { unitId: b.id }).expect(200);
    expect(moved.body.data.unit).toMatchObject({ id: b.id });
    expect(moved.body.data.team.unit).toMatchObject({ id: b.id });

    const none = await kit.admin.write('post', url, admin, { name: `Đội ${teamWorld.tag} 2` }).expect(201);
    expect(none.body.data.unit).toBeNull();
    const bad = await kit.admin.write('post', url, admin, { name: `Đội ${teamWorld.tag} 3`, unitId: '00000000-0000-4000-8000-000000000000' });
    expect(bad.body.error.code).toBe('UNIT_NOT_FOUND');
    await createTeamPlayers(kit.admin, teamWorld, 1);
  });

  it('online registration approval defaults the entry unit from the player and warns for an ambiguous pair', async () => {
    const [a, b] = [await unit('R1'), await unit('R2')];
    const [p, q, r] = [await man('reg1'), await man('reg2'), await man('reg3')];
    await addStint(kit.admin, admin, p.id, a.id, '2026-01-01');
    await addStint(kit.admin, admin, q.id, a.id, '2026-01-01');
    await addStint(kit.admin, admin, r.id, b.id, '2026-01-01');
    const visitor = await kit.visitor('unit-owner');
    visitorIds.push(visitor.id);
    for (const player of [p, q, r]) await createClaim(prisma(), { publicUserId: visitor.id, playerId: player.id, status: 'APPROVED' });
    const approve = (id: string) => kit.admin.write('post', `${API}/registrations/${id}/approve`, admin, {});

    const single = await createRegistration(prisma(), { registrantId: visitor.id, subEventId: fx.subEvents.MS!, playerIds: [p.id] });
    const ok = await approve(single.id).expect(200);
    expect(await entryUnit(ok.body.data.entryId)).toBe(a.id);

    const pair = await createRegistration(prisma(), { registrantId: visitor.id, subEventId: fx.subEvents.MD!, playerIds: [q.id, r.id] });
    const mixed = await approve(pair.id).expect(200);
    expect(await entryUnit(mixed.body.data.entryId)).toBeNull();
    expect(mixed.body.warnings.some((w: string) => w.includes(AMBIGUOUS))).toBe(true);
  });

  it('fill-units sets only empty units where the default is clear and lists ambiguous pairs', async () => {
    const [a, b] = [await unit('F1'), await unit('F2')];
    const [p1, p2, p3, p4, p5, p6] = [await man('f1'), await man('f2'), await man('f3'), await man('f4'), await man('f5'), await man('f6')];
    // Entries are made before the stints, so every unit is empty.
    const single = (await enter('MS', { playerIds: [p1.id] }).expect(201)).body.data.id as string;
    const kept = (await enter('MS', { playerIds: [p2.id], unitId: b.id }).expect(201)).body.data.id as string;
    const bare = (await enter('MS', { playerIds: [p5.id] }).expect(201)).body.data.id as string;
    const mixed = (await enter('MD', { playerIds: [p3.id, p4.id] }).expect(201)).body.data.id as string;
    const gone = (await enter('MS', { playerIds: [p6.id] }).expect(201)).body.data.id as string;
    await kit.admin.write('patch', `${API}/entries/${gone}`, admin, { status: 'WITHDRAWN' }).expect(200);
    await addStint(kit.admin, admin, p6.id, a.id, '2026-01-01');
    await addStint(kit.admin, admin, p1.id, a.id, '2026-01-01');
    await addStint(kit.admin, admin, p2.id, a.id, '2026-01-01');
    await addStint(kit.admin, admin, p3.id, a.id, '2026-01-01');
    await addStint(kit.admin, admin, p4.id, b.id, '2026-01-01');

    await kit.admin.write('post', `${API}/sub-events/${fx.subEvents.MS}/entries/fill-units`, await kit.operatorCookie()).expect(403);
    const res = await kit.admin.write('post', `${API}/sub-events/${fx.subEvents.MS}/entries/fill-units`, admin).expect(200);
    expect(res.body.data.ambiguous).toEqual([]);
    expect(await entryUnit(single)).toBe(a.id);
    expect(await entryUnit(kept)).toBe(b.id);
    expect(await entryUnit(bare)).toBeNull();
    expect(await entryUnit(gone)).toBeNull();
    const trail = await prisma().auditLog.findMany({ where: { entityId: single, action: 'entry.update' } });
    expect(trail.some((row) => (row.after as { unitId?: string; bulk?: string }).unitId === a.id && (row.after as { bulk?: string }).bulk === 'fillUnits')).toBe(true);
    expect(await prisma().auditLog.count({ where: { entityId: gone, action: 'entry.update', after: { path: ['bulk'], equals: 'fillUnits' } } })).toBe(0);

    const doubles = await kit.admin.write('post', `${API}/sub-events/${fx.subEvents.MD}/entries/fill-units`, admin).expect(200);
    expect(doubles.body.data.ambiguous).toContain(mixed);
    expect(doubles.body.data.filled).toBe(0);
    expect(await entryUnit(mixed)).toBeNull();
    const audits = await prisma().auditLog.findMany({ where: { entityId: fx.subEvents.MS!, action: 'entry.fillUnits' } });
    expect(audits).toHaveLength(1);
    await kit.admin.write('post', `${API}/sub-events/00000000-0000-4000-8000-000000000000/entries/fill-units`, admin).expect(404);
  });

  it('import: Mã đơn vị wins, a blank cell takes the current unit, an old 15-column file is still valid, an unknown code is a row error', async () => {
    const [a, b] = [await unit('I1'), await unit('I2')];
    const withUnit = await seedPlayer(prisma(), importTag, 'Import A', { club: 'x' });
    const withStint = await seedPlayer(prisma(), importTag, 'Import B');
    const plain = await seedPlayer(prisma(), importTag, 'Import C');
    await prisma().playerUnitHistory.create({ data: { playerId: withStint.id, unitId: a.id, fromDate: new Date('2026-01-01T00:00:00Z') } });
    const row = (p: { code: string }, extra: object = {}) => ({ subEventCode: 'MS', player1Code: p.code, ...extra });

    const first = await runImport([row(withUnit, { unitCode: b.code.toLowerCase() }), row(withStint), row(plain), row({ code: withUnit.code }, { unitCode: 'KHONG-CO' })]);
    expect(first.status).toBe('validated');
    const errors = await prisma().importRow.findMany({ where: { importJobId: first.id, status: 'ERROR' }, select: { messages: true } });
    expect(JSON.stringify(errors)).toContain('Mã đơn vị \\"KHONG-CO\\" không có trong danh mục');
    expect(await commit(first.id)).toBe('done');
    const unitOf = async (playerId: string) =>
      (await prisma().entry.findFirst({ where: { subEventId: importEvent.subEvents.MS!, competitor: { playerId } }, select: { unitId: true } }))?.unitId;
    expect(await unitOf(withUnit.id)).toBe(b.id);
    expect(await unitOf(withStint.id)).toBe(a.id);
    expect(await unitOf(plain.id)).toBeNull();

    const oldHeaders = ENTRY_IMPORT_COLUMNS.slice(0, 15).map((column) => column.header);
    const old = await runImport([{ subEventCode: 'WS', player1Name: `Cu ${importTag}`, player1Gender: 'Nữ', player1BirthYear: 1995 }], oldHeaders);
    expect(old.status).toBe('validated');
    expect(await prisma().importJob.findUniqueOrThrow({ where: { id: old.id } })).toMatchObject({ validRows: 1, errorRows: 0 });

    const wrong = await runImport([row(plain)], [...oldHeaders, 'Sai tiêu đề']);
    expect(wrong.status).toBe('failed');
  });
});
