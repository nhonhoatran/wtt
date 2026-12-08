import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CCCD_LEAK_PATTERN } from '@kamito/shared';
import { API, randomCccd, startPlayerImportWorld } from './support/player-import-world.js';

describe('player-only import: commit = preview, role access, data minimisation (real Postgres)', () => {
  let w: Awaited<ReturnType<typeof startPlayerImportWorld>>;
  let operator: string;
  let umpire: string;
  let chief: string;

  beforeAll(async () => {
    w = await startPlayerImportWorld();
    [operator, umpire, chief] = await Promise.all([w.signInAs('RESULTS_OPERATOR'), w.signInAs('UMPIRE'), w.signInAs('CHIEF_REFEREE')]);
  }, 120_000);
  afterAll(async () => {
    await w?.close();
  });

  it('never matches a profile created earlier by the same job (batch size 1)', async () => {
    w.tuning.commitBatchSize = 1; // one row per transaction
    const label = w.name('Cùng tên');
    const id = await w.stage([
      { fullName: label, gender: 'Nam', birthDate: '10/10/2000', cccd: randomCccd() },
      { fullName: label, gender: 'Nam', birthDate: '10/10/2000' },
    ]);
    expect(await w.worker.validateImport(w.deps(), id)).toBe('validated');
    expect((await w.rowsOf(id)).map((row) => row.status)).toEqual(['VALID', 'VALID']);
    expect(await w.commit(id)).toBe('done');
    expect((await w.rowsOf(id)).map((row) => row.status)).toEqual(['COMMITTED', 'COMMITTED']);
    const made = await w.prisma().player.findMany({ where: { fullName: label }, include: { identity: true } });
    expect(made).toHaveLength(2);
    expect(made.filter((player) => player.identity).length).toBe(1);
    w.tuning.commitBatchSize = undefined;
  });

  it('hides PLAYERS jobs from staff without the players right and keeps digits out of messages', async () => {
    const id = await w.stage([
      { fullName: w.name('Lỗi'), gender: 'Nam', birthDate: '01/01/2000', cccd: '000000000000' },
      { fullName: w.name('Lỗi hai'), gender: 'Nam', birthDate: '01/01/2000', cccd: '12345' },
    ]);
    await w.worker.validateImport(w.deps(), id);
    const rows = await w.rowsOf(id);
    expect(rows.map((row) => row.status)).toEqual(['ERROR', 'ERROR']);
    expect(JSON.stringify(rows.map((row) => row.messages))).not.toMatch(/\d{4}/);
    expect((rows[0]!.messages as string[])[0]).toContain('không hợp lệ');

    await w.kit.get(`${API}/imports/${id}`, umpire).expect(404);
    await w.kit.get(`${API}/imports/${id}/rows`, umpire).expect(404);
    const listed = await w.kit.get(`${API}/imports?filter[kind]=PLAYERS&pageSize=100`, umpire).expect(200);
    expect(listed.body.data).toEqual([]);
    const all = await w.kit.get(`${API}/imports?pageSize=100`, umpire).expect(200);
    expect(all.body.data.some((job: { id: string }) => job.id === id)).toBe(false);

    for (const cookie of [operator, chief]) {
      await w.kit.get(`${API}/imports/${id}`, cookie).expect(200);
      const seen = await w.kit.get(`${API}/imports/${id}/rows`, cookie).expect(200);
      expect(JSON.stringify(seen.body)).not.toMatch(CCCD_LEAK_PATTERN);
      expect(JSON.stringify(seen.body)).not.toContain('cccdLast4');
      await w.kit.write('post', `${API}/imports/${id}/commit`, cookie, {}).expect(403);
      await w.kit.write('patch', `${API}/imports/${id}/rows/2`, cookie, { slot: 1, choice: 'NEW' }).expect(403);
    }
    const asAdmin = await w.kit.get(`${API}/imports?filter[kind]=PLAYERS&pageSize=100`, w.admin).expect(200);
    expect(asAdmin.body.data.some((job: { id: string }) => job.id === id)).toBe(true);
  });

  it('strips the CCCD hash and last 4 digits from rows once the job is DONE or FAILED', async () => {
    const done = await w.stage([{ fullName: w.name('Xong'), gender: 'Nam', birthDate: '02/02/2002', cccd: randomCccd() }]);
    await w.worker.validateImport(w.deps(), done);
    const before = JSON.stringify((await w.rowsOf(done)).map((row) => row.data));
    expect(before).toContain('cccdHash');
    expect(before).toContain('cccdLast4');
    expect(await w.commit(done)).toBe('done');
    const after = JSON.stringify((await w.rowsOf(done)).map((row) => row.data));
    expect(after).not.toContain('cccdHash');
    expect(after).not.toContain('cccdLast4');

    const failed = await w.stage([{ fullName: w.name('Hỏng'), gender: 'Nam', birthDate: '03/03/2003', cccd: randomCccd() }]);
    await w.worker.validateImport(w.deps(), failed);
    const job = await w.prisma().importJob.findUniqueOrThrow({ where: { id: failed } });
    await w.storage.delete(job.fileKey);
    expect(await w.commit(failed)).toBe('failed');
    expect((await w.prisma().importJob.findUniqueOrThrow({ where: { id: failed } })).status).toBe('FAILED');
    const left = JSON.stringify((await w.rowsOf(failed)).map((row) => row.data));
    expect(left).not.toContain('cccdHash');
    expect(left).not.toContain('cccdLast4');
  });

  for (const batchSize of [undefined, 1]) {
    it(`treats two rows that both mean the same new person as one (batch size ${batchSize ?? 'default'})`, async () => {
      const label = w.name(`Song sinh ${batchSize ?? 'mac dinh'}`);
      await w.kit.write('post', `${API}/players`, w.admin, { fullName: label, gender: 'MALE', birthDate: '1990-01-01' }).expect(201);
      const twin = { fullName: label, gender: 'Nam', birthDate: '05/05/2005' } as const;
      const id = await w.stage([twin, twin]);
      await w.worker.validateImport(w.deps(), id);
      expect((await w.rowsOf(id)).map((row) => row.status)).toEqual(['NEEDS_CONFIRM', 'NEEDS_CONFIRM']);
      await w.kit.write('patch', `${API}/imports/${id}/rows/2`, w.admin, { slot: 1, choice: 'NEW' }).expect(200);
      const second = await w.kit.write('patch', `${API}/imports/${id}/rows/3`, w.admin, { slot: 1, choice: 'NEW' }).expect(200);
      expect(second.body.data).toMatchObject({ status: 'ERROR', messages: ['Trùng dòng 2 trong file (cùng họ tên, giới tính, năm sinh)'] });
      expect((await w.rowsOf(id)).map((row) => row.status)).toEqual(['VALID', 'ERROR']);
      w.tuning.commitBatchSize = batchSize;
      expect(await w.commit(id)).toBe('done');
      w.tuning.commitBatchSize = undefined;
      expect((await w.rowsOf(id)).map((row) => row.status)).toEqual(['COMMITTED', 'ERROR']);
      expect(await w.prisma().player.count({ where: { fullName: label } })).toBe(2);
    });
  }

  it('seeds the same-person check at commit from rows an earlier batch created', async () => {
    // Force the duplicate back to VALID, as a job validated before the decide-time check existed would have left it.
    const label = w.name('Song sinh cũ');
    const twin = { fullName: label, gender: 'Nam', birthDate: '06/06/2006' } as const;
    const id = await w.stage([twin, twin]);
    await w.worker.validateImport(w.deps(), id);
    expect((await w.rowsOf(id)).map((row) => row.status)).toEqual(['VALID', 'ERROR']);
    await w.prisma().importRow.update({ where: { importJobId_rowNo: { importJobId: id, rowNo: 3 } }, data: { status: 'VALID', messages: [] } });
    w.tuning.commitBatchSize = 1;
    expect(await w.commit(id)).toBe('done');
    w.tuning.commitBatchSize = undefined;
    expect((await w.rowsOf(id)).map((row) => row.status)).toEqual(['COMMITTED', 'ERROR']);
    expect(await w.prisma().player.count({ where: { fullName: label } })).toBe(1);
  });

  it('strips the CCCD markers from VALIDATED jobs whose file the retention sweep deletes', async () => {
    const id = await w.stage([{ fullName: w.name('Quá hạn'), gender: 'Nam', birthDate: '04/04/2004', cccd: randomCccd() }]);
    await w.worker.validateImport(w.deps(), id);
    expect(JSON.stringify((await w.rowsOf(id)).map((row) => row.data))).toContain('cccdHash');
    await w.prisma().importJob.update({ where: { id }, data: { createdAt: new Date(Date.now() - 4000 * 24 * 3600 * 1000) } });
    await w.worker.cleanupImportFiles(w.deps());
    expect((await w.prisma().importJob.findUniqueOrThrow({ where: { id } })).fileDeletedAt).not.toBeNull();
    const left = JSON.stringify((await w.rowsOf(id)).map((row) => row.data));
    expect(left).not.toContain('cccdHash');
    expect(left).not.toContain('cccdLast4');
  });
});
