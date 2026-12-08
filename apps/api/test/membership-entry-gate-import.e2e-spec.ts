import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LocalObjectStorage } from '@kamito/shared/object-storage';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { MembershipGateKit } from './support/membership-gate-kit.js';
import { buildXlsx, cleanupImportData, createImportEvent, loadImportProcessors, seedPlayer, storeJob, type ImportEventFixture, type SheetRowInput, type WorkerImportModules } from './support/import-test-kit.js';

const ENV = { IMPORT_MAX_FILE_BYTES: 5 * 1024 * 1024, IMPORT_MAX_UNZIPPED_BYTES: 50 * 1024 * 1024, IMPORT_MAX_ROWS: 5000 };

describe('membership entry gate: Excel import (real Postgres + local storage)', () => {
  let kit: AuthTestKit;
  let dir: string;
  let storage: LocalObjectStorage;
  let worker: WorkerImportModules;
  let fixture: ImportEventFixture;
  let gate: MembershipGateKit;
  let adminId: string;
  let adminCookie: string;
  const tag = `G${randomUUID().slice(0, 6)}`;
  const deps = () => ({ prisma: kit.prisma, storage, env: ENV });
  const submit = async (rows: SheetRowInput[]) => {
    const id = await storeJob(kit.prisma, storage, { eventId: fixture.eventId, createdById: adminId, bytes: await buildXlsx(rows) });
    await worker.validateImport(deps(), id);
    return id;
  };
  const commit = async (id: string) => {
    await kit.prisma.importJob.update({ where: { id }, data: { status: 'COMMITTING' } });
    return worker.commitImport(deps(), id);
  };
  const row = (id: string) => kit.prisma.importRow.findFirstOrThrow({ where: { importJobId: id } });

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'kamito-import-gate-'));
    storage = new LocalObjectStorage(dir);
    kit = await AuthTestKit.start();
    worker = await loadImportProcessors();
    const admin = await kit.createUser({ role: 'ADMIN' });
    adminId = admin.id;
    adminCookie = await kit.signIn(admin);
    fixture = await createImportEvent(kit, adminCookie, tag);
    gate = new MembershipGateKit(kit.prisma, fixture.eventId);
  });

  afterAll(async () => {
    await gate.reset();
    await cleanupImportData(kit.prisma, [fixture.eventId], tag);
    await kit.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('switch off: rows validate as before, even for a brand-new player', async () => {
    await gate.setSwitch(false);
    const id = await submit([{ subEventCode: 'MS', player1Name: `Moi Tat ${tag}`, player1Gender: 'Nam', player1BirthYear: 1990 }]);
    expect(await row(id)).toMatchObject({ status: 'VALID' });
  });

  it('switch on: validate marks players without membership (existing and new) as ERROR with the reason', async () => {
    await gate.setSwitch(true);
    const player = await seedPlayer(kit.prisma, tag, 'Khong Hoi Vien');
    const existing = await submit([{ subEventCode: 'MS', player1Code: player.code }]);
    const found = await row(existing);
    expect(found.status).toBe('ERROR');
    expect((found.messages as string[]).join(' ')).toContain(`${player.fullName} chưa có hội viên năm ${await gate.year()}`);
    expect((found.data as { overridable?: boolean }).overridable).toBeFalsy();
    const fresh = await submit([{ subEventCode: 'MS', player1Name: `Moi Bat ${tag}`, player1Gender: 'Nam', player1BirthYear: 1990 }]);
    expect(await row(fresh)).toMatchObject({ status: 'ERROR' });
  });

  it('switch on: a PAID member validates and commits', async () => {
    await gate.setSwitch(true);
    const player = await seedPlayer(kit.prisma, tag, 'Co Hoi Vien');
    await gate.give(player.id, 'PAID');
    const id = await submit([{ subEventCode: 'MS', player1Code: player.code }]);
    expect(await row(id)).toMatchObject({ status: 'VALID' });
    expect(await commit(id)).toBe('done');
    expect(await kit.prisma.entry.count({ where: { competitor: { playerId: player.id } } })).toBe(1);
  });

  it('commit re-checks inside the batch: a switch turned on after the preview refuses the row, nothing is written', async () => {
    await gate.setSwitch(false);
    const player = await seedPlayer(kit.prisma, tag, 'Doi Y');
    const id = await submit([{ subEventCode: 'MS', player1Code: player.code }]);
    expect(await row(id)).toMatchObject({ status: 'VALID' });
    await gate.setSwitch(true);
    await commit(id);
    const after = await row(id);
    expect(after.status).not.toBe('COMMITTED');
    expect((after.messages as string[]).join(' ')).toContain('chưa có hội viên');
    expect(await kit.prisma.entry.count({ where: { competitor: { playerId: player.id } } })).toBe(0);
  });

  it('choosing a player on a pending row re-checks the membership (operator decision route)', async () => {
    await gate.setSwitch(true);
    const twin = await seedPlayer(kit.prisma, tag, 'Cho Chon', { birthYear: 1970 });
    const id = await submit([{ subEventCode: 'MS', player1Name: twin.fullName, player1Gender: 'Nam', player1BirthYear: 1999 }]);
    expect(await row(id)).toMatchObject({ status: 'NEEDS_CONFIRM' });
    const url = `/api/v1/admin/imports/${id}/rows/2`;
    const refused = await kit.write('patch', url, adminCookie, { slot: 1, choice: twin.id }).expect(200);
    expect(refused.body.data.status).toBe('ERROR');
    expect(refused.body.data.messages[0]).toContain('chưa có hội viên');
    await gate.give(twin.id, 'WAIVED');
    const again = await kit.write('patch', url, adminCookie, { slot: 1, choice: twin.id }).expect(200);
    expect(again.body.data.status).toBe('VALID');
  });

  it('a membership marked PAID between validate and commit lets the row commit', async () => {
    await gate.setSwitch(false);
    const player = await seedPlayer(kit.prisma, tag, 'Dong Phi Sau');
    const id = await submit([{ subEventCode: 'MS', player1Code: player.code }]);
    expect(await row(id)).toMatchObject({ status: 'VALID' });
    await gate.setSwitch(true);
    await gate.give(player.id, 'PAID');
    expect(await commit(id)).toBe('done');
    expect(await row(id)).toMatchObject({ status: 'COMMITTED' });
    expect(await kit.prisma.entry.count({ where: { competitor: { playerId: player.id } } })).toBe(1);
  });

  it('an update of an already confirmed entry is not gated, a new entry still is', async () => {
    await gate.setSwitch(false);
    const player = await seedPlayer(kit.prisma, tag, 'Da Co Suat');
    const competitor = await kit.prisma.competitor.create({ data: { type: 'PLAYER', playerId: player.id, displayName: player.fullName } });
    await kit.prisma.entry.create({ data: { subEventId: fixture.subEvents.MS!, competitorId: competitor.id } });
    await gate.setSwitch(true);
    const id = await submit([{ subEventCode: 'MS', player1Code: player.code, seed: 4 }]);
    expect(await row(id)).toMatchObject({ status: 'VALID', plannedAction: 'UPDATE_ENTRY' });
    expect(await commit(id)).toBe('done');
    expect(await kit.prisma.entry.findFirstOrThrow({ where: { competitorId: competitor.id } })).toMatchObject({ seed: 4 });
    const fresh = await seedPlayer(kit.prisma, tag, 'Moi Vao');
    expect(await row(await submit([{ subEventCode: 'MS', player1Code: fresh.code }]))).toMatchObject({ status: 'ERROR', messages: [expect.stringContaining('chưa có hội viên')] });
  });

  it('operator decision on a row that updates a confirmed entry is not gated', async () => {
    await gate.setSwitch(false);
    const twin = await seedPlayer(kit.prisma, tag, 'Quyet Dinh Cu', { birthYear: 1970 });
    const competitor = await kit.prisma.competitor.create({ data: { type: 'PLAYER', playerId: twin.id, displayName: twin.fullName } });
    await kit.prisma.entry.create({ data: { subEventId: fixture.subEvents.MS!, competitorId: competitor.id } });
    await gate.setSwitch(true);
    const id = await submit([{ subEventCode: 'MS', player1Name: twin.fullName, player1Gender: 'Nam', player1BirthYear: 1999 }]);
    expect(await row(id)).toMatchObject({ status: 'NEEDS_CONFIRM' });
    const decided = await kit.write('patch', `/api/v1/admin/imports/${id}/rows/2`, adminCookie, { slot: 1, choice: twin.id }).expect(200);
    expect(decided.body.data.status).toBe('VALID');
  });
});
