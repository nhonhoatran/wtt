import { PassThrough } from 'node:stream';
import ExcelJS from 'exceljs';
import type { Response } from 'express';
import { describe, expect, it } from 'vitest';
import { streamMatchSheet } from './match-export-support.js';

/** A PassThrough that quacks like the parts of an express Response the workbook writer touches. */
function fakeResponse() {
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  const res = Object.assign(stream, {
    status: () => res,
    setHeader: () => res,
    removeHeader: () => res,
    headersSent: false,
  });
  return { res: res as unknown as Response, body: () => Buffer.concat(chunks) };
}

const rows = (count: number) => Array.from({ length: count }, (_, i) => ({ id: String(i + 1).padStart(5, '0') }));

describe('streamMatchSheet preparePage', () => {
  it('runs once per page before that page rows are written, including the second page', async () => {
    const all = rows(1001);
    const events: string[] = [];
    const { res, body } = fakeResponse();
    await streamMatchSheet(
      res,
      { fileName: 'x.xlsx', sheetName: 'S', columns: [{ header: 'Id', width: 8 }] },
      async (cursor, take) => {
        const start = cursor ? all.findIndex((r) => r.id === cursor) + 1 : 0;
        events.push(`fetch:${cursor ?? 'first'}`);
        return all.slice(start, start + take);
      },
      (item) => {
        if (item.id === '00001' || item.id === '01000' || item.id === '01001') events.push(`row:${item.id}`);
        return [item.id];
      },
      async (items) => {
        events.push(`prepare:${items.length}`);
      },
    );
    expect(events).toEqual([
      'fetch:first', 'prepare:1000', 'row:00001', 'row:01000',
      'fetch:01000', 'prepare:1', 'row:01001',
    ]);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(body() as never);
    expect(workbook.worksheets[0]!.rowCount).toBe(1002);
  });

  it('is optional: callers without it are unchanged', async () => {
    const { res, body } = fakeResponse();
    await streamMatchSheet(res, { fileName: 'x.xlsx', sheetName: 'S', columns: [{ header: 'Id', width: 8 }] }, async () => rows(2), (i) => [i.id]);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(body() as never);
    expect(workbook.worksheets[0]!.rowCount).toBe(3);
  });

  it('cuts the download when the hook fails mid-stream', async () => {
    const { res } = fakeResponse();
    Object.assign(res, { headersSent: true });
    await streamMatchSheet(
      res,
      { fileName: 'x.xlsx', sheetName: 'S', columns: [{ header: 'Id', width: 8 }] },
      async () => rows(1),
      (i) => [i.id],
      async () => {
        throw new Error('boom');
      },
    );
    expect(res.destroyed).toBe(true);
  });
});
