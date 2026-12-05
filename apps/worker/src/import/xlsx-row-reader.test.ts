import ExcelJS from 'exceljs';
import { ENTRY_IMPORT_COLUMNS, type EntryImportColumn } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { readEntryRows } from './xlsx-row-reader.js';

const MAX_UNZIPPED = 50 * 1024 * 1024;
const templateHeaders = (ENTRY_IMPORT_COLUMNS as readonly EntryImportColumn[]).filter((column) => !column.optional).map((column) => column.header);

async function workbookOf(headers: string[], rows: string[][]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Đăng ký');
  sheet.addRow(headers);
  rows.forEach((row) => sheet.addRow(row));
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

const row = (extra: string[] = []) => ['MS', 'KMT001', 'Nguyễn Văn An', ...Array(templateHeaders.length - 3).fill(''), ...extra];

describe('entry import header', () => {
  it('reads the unit column when its header is "Mã đơn vị"', async () => {
    const rows = await readEntryRows(await workbookOf([...templateHeaders, 'Mã đơn vị'], [row(['HANOI'])]), 100, MAX_UNZIPPED);
    expect(rows[0]?.cells.unitCode).toBe('HANOI');
  });

  it('reads a 15-column template and a legacy export (status in column 16) with no unit column', async () => {
    const template = await readEntryRows(await workbookOf(templateHeaders, [row()]), 100, MAX_UNZIPPED);
    expect(template[0]?.cells.unitCode).toBe('');
    const legacy = await readEntryRows(await workbookOf([...templateHeaders, 'Trạng thái'], [row(['Đã xác nhận'])]), 100, MAX_UNZIPPED);
    expect(legacy).toHaveLength(1);
    expect(legacy[0]?.cells.unitCode).toBe('');
  });

  it('ignores stray text under an empty column-16 header', async () => {
    const rows = await readEntryRows(await workbookOf([...templateHeaders, ''], [row(['ghi chú lạ'])]), 100, MAX_UNZIPPED);
    expect(rows[0]?.cells.unitCode).toBe('');
  });

  it('still refuses any other header text in column 16', async () => {
    await expect(readEntryRows(await workbookOf([...templateHeaders, 'Ghi chú khác'], [row()]), 100, MAX_UNZIPPED)).rejects.toThrow(/Cột 16 phải có tiêu đề "Mã đơn vị"/);
  });
});
