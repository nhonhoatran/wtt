import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CCCD_LEAK_PATTERN, PLAYER_IMPORT_COLUMNS } from '@kamito/shared';
import { decryptCccd } from '@kamito/shared/player-identity-crypto';
import { addStint, createUnit } from './support/unit-fixtures.js';
import { API, randomCccd as digits, startPlayerImportWorld } from './support/player-import-world.js';

describe('player-only import (real Postgres)', () => {
  let w: Awaited<ReturnType<typeof startPlayerImportWorld>>;
  let operator: string;
  const prisma = () => w.prisma();
  const stage: typeof w.stage = (...a) => w.stage(...a);
  const commit: typeof w.commit = (...a) => w.commit(...a);
  const rowsOf: typeof w.rowsOf = (...a) => w.rowsOf(...a);
  const name = (label: string) => w.name(label);
  const deps = (...a: Parameters<typeof w.deps>) => w.deps(...a);
  const tag = () => w.tag;
  beforeAll(async () => {
    w = await startPlayerImportWorld();
    operator = await w.signInAs('RESULTS_OPERATOR');
  }, 120_000);
  afterAll(async () => {
    if (w) await w.close();
  });

  it('serves a one-sheet template with the exact headers and a fake sample row', async () => {
    const res = await w.kit.get(`${API}/imports/template?kind=PLAYERS`, w.admin).buffer(true).parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (c: Buffer) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); }).expect(200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(res.body as never);
    const sheet = book.worksheets[0]!;
    expect((sheet.getRow(1).values as string[]).slice(1)).toEqual(PLAYER_IMPORT_COLUMNS.map((c) => c.header));
    expect(String(sheet.getRow(2).getCell(5).value)).toBe('000000000000');
    await w.kit.get(`${API}/imports/template?kind=PLAYERS`, operator).expect(403);
    await w.kit.get(`${API}/imports/template`, w.admin).expect(422); // entries template still needs an event
  });

  it('creates an eventless PLAYERS job for staff who may create players only; entries keep requiring an event', async () => {
    const body = { fileName: 'vdv.xlsx', fileSize: 1234 };
    const created = await w.kit.write('post', `${API}/imports`, w.admin, { kind: 'PLAYERS', ...body }).expect(201);
    w.jobIds.push(created.body.data.id);
    const view = await w.kit.get(`${API}/imports/${created.body.data.id}`, w.admin).expect(200);
    expect(view.body.data).toMatchObject({ kind: 'PLAYERS', eventId: null, event: null });
    await w.kit.write('post', `${API}/imports`, operator, { kind: 'PLAYERS', ...body }).expect(403);
    await w.kit.write('post', `${API}/imports`, w.admin, body).expect(422); // no kind = ENTRIES, which needs eventId
    await w.kit.write('post', `${API}/imports`, w.admin, { kind: 'PLAYERS', eventId: '00000000-0000-4000-8000-000000000000', ...body }).expect(422);
    const listed = await w.kit.get(`${API}/imports?filter[kind]=PLAYERS&pageSize=100`, w.admin).expect(200);
    expect(listed.body.data.some((job: { id: string }) => job.id === created.body.data.id)).toBe(true);
  });

  it('validates new / CCCD-hit / duplicate-CCCD rows, keeps PII out of row data, then commits', async () => {
    const unit = await createUnit(w.kit, w.admin, w.unitWorld, 'IMP');
    const known = (await w.kit.write('post', `${API}/players`, w.admin, { fullName: name('Có sẵn'), gender: 'MALE', birthDate: '2003-04-05' }).expect(201)).body.data as { id: string; code: string };
    const heldDigits = digits();
    await w.kit.write('put', `${API}/players/${known.id}/identity`, w.admin, { cccd: heldDigits }).expect(200);
    const fresh = digits();
    const phone = '0912345678';
    const email = `new-${tag().toLowerCase()}@example.com`;
    const id = await stage([
      { fullName: name('Mới'), gender: 'Nữ', birthDate: '15/03/2006', cccd: fresh, unitCode: unit.code, phone, email },
      { fullName: name('Có sẵn'), gender: 'Nam', birthDate: '05/04/2003', cccd: heldDigits, unitCode: unit.code, phone, email },
      { fullName: name('Trùng'), gender: 'Nam', birthDate: '01/01/2000', cccd: fresh },
    ]);
    expect(await w.worker.validateImport(deps(), id)).toBe('validated');
    const rows = await rowsOf(id);
    expect(rows.map((row) => row.status)).toEqual(['VALID', 'VALID', 'ERROR']);
    expect(rows.map((row) => row.plannedAction)).toEqual(['CREATE_PLAYER', 'UPDATE_PLAYER', 'CREATE_PLAYER']);
    expect(rows[2]!.messages).toEqual(['CCCD trùng với dòng 2 trong file']);
    const stored = JSON.stringify(rows.map((row) => [row.data, row.messages]));
    expect(stored).not.toMatch(CCCD_LEAK_PATTERN);
    for (const secret of [fresh, heldDigits, phone, email, '2006-03-15', '15/03/2006', '2003-04-05']) expect(stored).not.toContain(secret);

    const api = await w.kit.get(`${API}/imports/${id}/rows`, w.admin).expect(200);
    expect(JSON.stringify(api.body)).not.toContain('cccdHash');
    expect(api.body.data[0].data.cccdLast4).toBe(fresh.slice(-4));
    const asOperator = await w.kit.get(`${API}/imports/${id}/rows`, operator).expect(200);
    expect(JSON.stringify(asOperator.body)).not.toContain('cccdLast4');

    expect(await commit(id)).toBe('done');
    const after = await rowsOf(id);
    expect(after.map((row) => row.status)).toEqual(['COMMITTED', 'COMMITTED', 'ERROR']);
    const created = await prisma().player.findFirstOrThrow({ where: { fullName: name('Mới') }, include: { identity: true, unitHistory: true } });
    expect(created).toMatchObject({ gender: 'FEMALE', birthYear: 2006, phone, email, isPublicProfile: false, noindex: true });
    expect(created.birthDate?.toISOString().slice(0, 10)).toBe('2006-03-15');
    expect(created.identity!.cccdLast4).toBe(fresh.slice(-4));
    expect(decryptCccd(created.identity!, created.id, w.keys)).toBe(fresh);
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
    const [u1, u2] = [await createUnit(w.kit, w.admin, w.unitWorld, 'AAA'), await createUnit(w.kit, w.admin, w.unitWorld, 'BBB')];
    const p = (await w.kit.write('post', `${API}/players`, w.admin, { fullName: name('Quy tắc'), gender: 'FEMALE', birthDate: '2002-02-02', phone: '0900000001' }).expect(201)).body.data as { id: string; code: string };
    await addStint(w.kit, w.admin, p.id, u1.id, '2024-01-01');
    const id = await stage([
      { playerCode: p.code, fullName: name('Quy tắc'), gender: 'Nữ', birthDate: '03/02/2002' },
      { playerCode: p.code, fullName: name('Quy tắc'), gender: 'Nữ', birthDate: '02/02/2002', unitCode: u2.code },
      { playerCode: p.code, fullName: name('Quy tắc'), gender: 'Nữ', birthDate: '02/02/2002', unitCode: u1.code, phone: '0999999999' },
    ]);
    await w.worker.validateImport(deps(), id);
    const rows = await rowsOf(id);
    expect(rows.map((row) => row.status)).toEqual(['ERROR', 'ERROR', 'VALID']);
    expect((rows[0]!.messages as string[])[0]).toContain('Ngày sinh khác');
    expect((rows[1]!.messages as string[])[0]).toContain('Đơn vị khác hệ thống');
    await commit(id);
    expect((await prisma().player.findUniqueOrThrow({ where: { id: p.id } })).phone).toBe('0900000001');
    expect(await prisma().playerUnitHistory.count({ where: { playerId: p.id } })).toBe(1);
  });

  it('asks to confirm a same-name profile and commits the operator choice', async () => {
    const existing = (await w.kit.write('post', `${API}/players`, w.admin, { fullName: name('Trùng tên'), gender: 'MALE', birthDate: '1999-09-09' }).expect(201)).body.data as { id: string };
    const id = await stage([{ fullName: name('Trùng tên'), gender: 'Nam', birthDate: '09/09/2001', email: `same-${tag().toLowerCase()}@example.com` }]);
    await w.worker.validateImport(deps(), id);
    const [row] = await rowsOf(id);
    expect(row!.status).toBe('NEEDS_CONFIRM');
    expect(row!.candidatePlayerIds).toEqual({ '1': [existing.id] });
    await w.kit.write('patch', `${API}/imports/${id}/rows/${row!.rowNo}`, w.admin, { slot: 1, choice: 'NEW' }).expect(200);
    expect((await rowsOf(id))[0]!.status).toBe('VALID');
    await commit(id);
    expect(await prisma().player.count({ where: { fullName: name('Trùng tên') } })).toBe(2);
  });

  it('stays inert without keys: CCCD cells are errors, rows without a CCCD still import', async () => {
    const id = await stage([
      { fullName: name('Không khóa 1'), gender: 'Nam', birthDate: '01/01/2001', cccd: digits() },
      { fullName: name('Không khóa 2'), gender: 'Nam', birthDate: '01/01/2001' },
    ]);
    expect(await w.worker.validateImport(deps(null), id)).toBe('validated');
    const rows = await rowsOf(id);
    expect(rows.map((r) => r.status)).toEqual(['ERROR', 'VALID']);
    expect(rows[0]!.messages).toEqual(['Chưa cấu hình mã hóa CCCD trên máy chủ']);
    await commit(id, null);
    expect(await prisma().player.count({ where: { fullName: name('Không khóa 2') } })).toBe(1);
  });

  it('rejects a file whose header is not the player template', async () => {
    const id = await stage([{ fullName: name('X'), gender: 'Nam', birthDate: '01/01/2001' }], ['Mã nội dung', 'Mã VĐV 1']);
    expect(await w.worker.validateImport(deps(), id)).toBe('failed');
    expect((await prisma().importJob.findUniqueOrThrow({ where: { id } })).failureReason).toContain('Cột 1 phải có tiêu đề');
  });
});
