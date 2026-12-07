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
});
