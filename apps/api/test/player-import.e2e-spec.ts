import { mkdtemp, rm } from 'node:fs/promises';
import { randomBytes, randomInt } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CCCD_LEAK_PATTERN, PLAYER_IMPORT_COLUMNS } from '@kamito/shared';
import { LocalObjectStorage } from '@kamito/shared/object-storage';
import { decryptCccd, parseIdentityKeys } from '@kamito/shared/player-identity-crypto';
import { AuthTestKit } from './support/auth-test-kit.js';
import { loadImportProcessors, storeJob, type ImportDeps, type WorkerImportModules } from './support/import-test-kit.js';
import { buildPlayersXlsx, type PlayerSheetRow } from './support/player-import-kit.js';
import { addStint, cleanupUnits, createUnit, unitWorld } from './support/unit-fixtures.js';

const API = '/api/v1/admin';
const ENV = { IMPORT_MAX_FILE_BYTES: 5 * 1024 * 1024, IMPORT_MAX_UNZIPPED_BYTES: 50 * 1024 * 1024, IMPORT_MAX_ROWS: 5000 };
const KEY_ENV = { PLAYER_IDENTITY_ENC_KEYS: `1:${randomBytes(32).toString('base64')}`, PLAYER_IDENTITY_HMAC_KEY: randomBytes(32).toString('base64') };
const digits = () => Array.from({ length: 12 }, () => randomInt(0, 10)).join('');

describe('player-only import (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let adminId: string;
  let operator: string;
  let dir: string;
  let storage: LocalObjectStorage;
  let worker: WorkerImportModules;
  const tag = randomBytes(3).toString('hex').toUpperCase();
  const world = unitWorld();
  const jobIds: string[] = [];
  const saved: Record<string, string | undefined> = {};
  const keys = parseIdentityKeys(KEY_ENV)!;
  const prisma = () => kit.prisma;
  const deps = (identityKeys: ImportDeps['identityKeys'] = keys): ImportDeps => ({ prisma: prisma(), storage, env: ENV, identityKeys });
  const stage = async (rows: PlayerSheetRow[], headers?: string[]) => {
    const id = await storeJob(prisma(), storage, { eventId: null, kind: 'PLAYERS', createdById: adminId, bytes: await buildPlayersXlsx(rows, headers) });
    jobIds.push(id);
    return id;
  };
  const commit = async (id: string, identityKeys?: ImportDeps['identityKeys']) => {
    await prisma().importJob.update({ where: { id }, data: { status: 'COMMITTING' } });
    return worker.commitImport(deps(identityKeys), id);
  };
  const rowsOf = (id: string) => prisma().importRow.findMany({ where: { importJobId: id }, orderBy: { rowNo: 'asc' } });
  const name = (label: string) => `Hồ sơ ${label} ${tag}`;

  beforeAll(async () => {
    for (const key of Object.keys(KEY_ENV)) saved[key] = process.env[key];
    Object.assign(process.env, KEY_ENV);
    kit = await AuthTestKit.start();
    const user = await kit.createUser({ role: 'ADMIN' });
    adminId = user.id;
    admin = await kit.signIn(user);
    await kit.write('post', '/api/v1/auth/step-up', admin, { password: user.password }).expect(200);
    operator = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
    dir = await mkdtemp(path.join(tmpdir(), 'kamito-player-import-'));
    storage = new LocalObjectStorage(dir);
    worker = await loadImportProcessors();
  }, 120_000);

  afterAll(async () => {
    if (kit) {
      const players = await prisma().player.findMany({ where: { fullName: { contains: tag } }, select: { id: true } });
      await prisma().auditLog.deleteMany({ where: { entityId: { in: [...jobIds, ...players.map((p) => p.id)] } } });
      await prisma().importJob.deleteMany({ where: { id: { in: jobIds } } });
      await prisma().player.deleteMany({ where: { id: { in: players.map((p) => p.id) } } });
      await cleanupUnits(kit, world);
      await kit.close();
    }
    if (dir) await rm(dir, { recursive: true, force: true });
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('serves a one-sheet template with the exact headers and a fake sample row', async () => {
    const res = await kit.get(`${API}/imports/template?kind=PLAYERS`, admin).buffer(true).parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (c: Buffer) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); }).expect(200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(res.body as never);
    const sheet = book.worksheets[0]!;
    expect((sheet.getRow(1).values as string[]).slice(1)).toEqual(PLAYER_IMPORT_COLUMNS.map((c) => c.header));
    expect(String(sheet.getRow(2).getCell(5).value)).toBe('000000000000');
    await kit.get(`${API}/imports/template?kind=PLAYERS`, operator).expect(403);
    await kit.get(`${API}/imports/template`, admin).expect(422); // entries template still needs an event
  });

  it('creates an eventless PLAYERS job for staff who may create players only; entries keep requiring an event', async () => {
    const body = { fileName: 'vdv.xlsx', fileSize: 1234 };
    const created = await kit.write('post', `${API}/imports`, admin, { kind: 'PLAYERS', ...body }).expect(201);
    jobIds.push(created.body.data.id);
    const view = await kit.get(`${API}/imports/${created.body.data.id}`, admin).expect(200);
    expect(view.body.data).toMatchObject({ kind: 'PLAYERS', eventId: null, event: null });
    await kit.write('post', `${API}/imports`, operator, { kind: 'PLAYERS', ...body }).expect(403);
    await kit.write('post', `${API}/imports`, admin, body).expect(422); // no kind = ENTRIES, which needs eventId
    await kit.write('post', `${API}/imports`, admin, { kind: 'PLAYERS', eventId: '00000000-0000-4000-8000-000000000000', ...body }).expect(422);
    const listed = await kit.get(`${API}/imports?kind=PLAYERS&pageSize=100`, admin).expect(200);
    expect(listed.body.data.some((job: { id: string }) => job.id === created.body.data.id)).toBe(true);
  });

  it('validates new / CCCD-hit / duplicate-CCCD rows, keeps PII out of row data, then commits', async () => {
    const unit = await createUnit(kit, admin, world, 'IMP');
    const known = (await kit.write('post', `${API}/players`, admin, { fullName: name('Có sẵn'), gender: 'MALE', birthDate: '2003-04-05' }).expect(201)).body.data as { id: string; code: string };
    const heldDigits = digits();
    await kit.write('put', `${API}/players/${known.id}/identity`, admin, { cccd: heldDigits }).expect(200);
    const fresh = digits();
    const phone = '0912345678';
    const email = `new-${tag.toLowerCase()}@example.com`;
    const id = await stage([
      { fullName: name('Mới'), gender: 'Nữ', birthDate: '15/03/2006', cccd: fresh, unitCode: unit.code, phone, email },
      { fullName: name('Có sẵn'), gender: 'Nam', birthDate: '05/04/2003', cccd: heldDigits, unitCode: unit.code, phone, email },
      { fullName: name('Trùng'), gender: 'Nam', birthDate: '01/01/2000', cccd: fresh },
    ]);
    expect(await worker.validateImport(deps(), id)).toBe('validated');
    const rows = await rowsOf(id);
    expect(rows.map((row) => row.status)).toEqual(['VALID', 'VALID', 'ERROR']);
    expect(rows.map((row) => row.plannedAction)).toEqual(['CREATE_PLAYER', 'UPDATE_PLAYER', 'CREATE_PLAYER']);
    expect(rows[2]!.messages).toEqual([`CCCD …${fresh.slice(-4)} trùng với dòng 2 trong file`]);
    const stored = JSON.stringify(rows.map((row) => [row.data, row.messages]));
    expect(stored).not.toMatch(CCCD_LEAK_PATTERN);
    for (const secret of [fresh, heldDigits, phone, email, '2006-03-15', '15/03/2006', '2003-04-05']) expect(stored).not.toContain(secret);

    const api = await kit.get(`${API}/imports/${id}/rows`, admin).expect(200);
    expect(JSON.stringify(api.body)).not.toContain('cccdHash');
    expect(api.body.data[0].data.cccdLast4).toBe(fresh.slice(-4));
    const asOperator = await kit.get(`${API}/imports/${id}/rows`, operator).expect(200);
    expect(JSON.stringify(asOperator.body)).not.toContain('cccdLast4');

    expect(await commit(id)).toBe('done');
    const after = await rowsOf(id);
    expect(after.map((row) => row.status)).toEqual(['COMMITTED', 'COMMITTED', 'ERROR']);
    const created = await prisma().player.findFirstOrThrow({ where: { fullName: name('Mới') }, include: { identity: true, unitHistory: true } });
    expect(created).toMatchObject({ gender: 'FEMALE', birthYear: 2006, phone, email, isPublicProfile: false, noindex: true });
    expect(created.birthDate?.toISOString().slice(0, 10)).toBe('2006-03-15');
    expect(created.identity!.cccdLast4).toBe(fresh.slice(-4));
    expect(decryptCccd(created.identity!, created.id, keys)).toBe(fresh);
    expect(created.unitHistory).toMatchObject([{ unitId: unit.id, toDate: null }]);
    const linked = await prisma().player.findUniqueOrThrow({ where: { id: known.id }, include: { unitHistory: true } });
    expect(linked).toMatchObject({ phone, email }); // blanks filled
    expect(linked.unitHistory).toHaveLength(1);
    expect(await prisma().player.count({ where: { fullName: name('Trùng') } })).toBe(0);
    expect(await prisma().player.count({ where: { fullName: name('Có sẵn') } })).toBe(1);

    const audits = await prisma().auditLog.findMany({ where: { entityId: { in: [created.id, known.id, id] } } });
    expect(JSON.stringify(audits)).not.toMatch(CCCD_LEAK_PATTERN);
    expect(JSON.stringify(audits)).not.toContain(phone);
    expect(audits.some((row) => row.action === 'player.create' && (row.after as { source?: string }).source === 'import')).toBe(true);
    expect((await prisma().importJob.findUniqueOrThrow({ where: { id } })).status).toBe('DONE');
  });

  it('applies the fill-blanks policy: a differing birth date or another current unit is an error, phone is kept', async () => {
    const [u1, u2] = [await createUnit(kit, admin, world, 'AAA'), await createUnit(kit, admin, world, 'BBB')];
    const p = (await kit.write('post', `${API}/players`, admin, { fullName: name('Quy tắc'), gender: 'FEMALE', birthDate: '2002-02-02', phone: '0900000001' }).expect(201)).body.data as { id: string; code: string };
    await addStint(kit, admin, p.id, u1.id, '2024-01-01');
    const id = await stage([
      { playerCode: p.code, fullName: name('Quy tắc'), gender: 'Nữ', birthDate: '03/02/2002' },
      { playerCode: p.code, fullName: name('Quy tắc'), gender: 'Nữ', birthDate: '02/02/2002', unitCode: u2.code },
      { playerCode: p.code, fullName: name('Quy tắc'), gender: 'Nữ', birthDate: '02/02/2002', unitCode: u1.code, phone: '0999999999' },
    ]);
    await worker.validateImport(deps(), id);
    const rows = await rowsOf(id);
    expect(rows.map((row) => row.status)).toEqual(['ERROR', 'ERROR', 'VALID']);
    expect((rows[0]!.messages as string[])[0]).toContain('Ngày sinh khác');
    expect((rows[1]!.messages as string[])[0]).toContain('Đơn vị khác hệ thống');
    await commit(id);
    expect((await prisma().player.findUniqueOrThrow({ where: { id: p.id } })).phone).toBe('0900000001');
    expect(await prisma().playerUnitHistory.count({ where: { playerId: p.id } })).toBe(1);
  });

  it('asks to confirm a same-name profile and commits the operator choice', async () => {
    const existing = (await kit.write('post', `${API}/players`, admin, { fullName: name('Trùng tên'), gender: 'MALE', birthDate: '1999-09-09' }).expect(201)).body.data as { id: string };
    const id = await stage([{ fullName: name('Trùng tên'), gender: 'Nam', birthDate: '09/09/2001', email: `same-${tag.toLowerCase()}@example.com` }]);
    await worker.validateImport(deps(), id);
    const [row] = await rowsOf(id);
    expect(row!.status).toBe('NEEDS_CONFIRM');
    expect(row!.candidatePlayerIds).toEqual({ '1': [existing.id] });
    await kit.write('patch', `${API}/imports/${id}/rows/${row!.rowNo}`, admin, { slot: 1, choice: 'NEW' }).expect(200);
    expect((await rowsOf(id))[0]!.status).toBe('VALID');
    await commit(id);
    expect(await prisma().player.count({ where: { fullName: name('Trùng tên') } })).toBe(2);
  });

  it('stays inert without keys: CCCD cells are errors, rows without a CCCD still import', async () => {
    const id = await stage([
      { fullName: name('Không khóa 1'), gender: 'Nam', birthDate: '01/01/2001', cccd: digits() },
      { fullName: name('Không khóa 2'), gender: 'Nam', birthDate: '01/01/2001' },
    ]);
    expect(await worker.validateImport(deps(null), id)).toBe('validated');
    const rows = await rowsOf(id);
    expect(rows.map((r) => r.status)).toEqual(['ERROR', 'VALID']);
    expect(rows[0]!.messages).toEqual(['Chưa cấu hình mã hóa CCCD trên máy chủ']);
    await commit(id, null);
    expect(await prisma().player.count({ where: { fullName: name('Không khóa 2') } })).toBe(1);
  });

  it('rejects a file whose header is not the player template', async () => {
    const id = await stage([{ fullName: name('X'), gender: 'Nam', birthDate: '01/01/2001' }], ['Mã nội dung', 'Mã VĐV 1']);
    expect(await worker.validateImport(deps(), id)).toBe('failed');
    expect((await prisma().importJob.findUniqueOrThrow({ where: { id } })).failureReason).toContain('Cột 1 phải có tiêu đề');
  });
});
