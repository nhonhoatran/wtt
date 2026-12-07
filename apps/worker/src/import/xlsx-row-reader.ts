import { ENTRY_IMPORT_COLUMNS, normalizePersonName, type EntryImportColumn, type EntryImportRawRow } from '@kamito/shared';
import ExcelJS from 'exceljs';
import { unzipSync, zipSync } from 'fflate';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ImportFailure } from './import-row-types.js';

export interface SheetRowOf<Cells> {
  rowNo: number;
  cells: Cells;
}
export type SheetRow = SheetRowOf<EntryImportRawRow>;

/** Plain text of a cell: formulas give their result, rich text its runs, dates ISO date. */
export function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if ('richText' in value) return value.richText.map((run) => run.text).join('').trim();
  if ('result' in value) return cellText(value.result as ExcelJS.CellValue);
  if ('text' in value) return cellText(value.text as ExcelJS.CellValue);
  if ('error' in value) return '';
  return '';
}

const headerKey = (text: string) => normalizePersonName(text);

/** Header text of the status column an entries export carries after the template columns. */
const EXPORT_STATUS_HEADER = 'Trạng thái';

/** Checks the header row; returns the indexes of optional columns the file does not have (their cells are then read as empty). */
function assertHeader(header: ExcelJS.Row | undefined, columns: readonly EntryImportColumn[]): Set<number> {
  const absent = new Set<number>();
  columns.forEach((column, i) => {
    const actual = header ? cellText(header.getCell(i + 1).value) : '';
    // Files written before an optional column existed leave its header cell empty, and an older entries export has the
    // status column there; both mean the column is absent. Any other text still fails.
    if (column.optional && header && (!actual || headerKey(actual) === headerKey(EXPORT_STATUS_HEADER))) {
      absent.add(i);
      return;
    }
    if (headerKey(actual) !== headerKey(column.header)) {
      throw new ImportFailure(`Cột ${i + 1} phải có tiêu đề "${column.header}", file đang có "${actual || '(trống)'}"`);
    }
  });
  return absent;
}

const SHEET_ENTRY = /^xl\/worksheets\/sheet\d+\.xml$/;

/** exceljs' stream reader drops zip entries that follow a worksheet, so worksheets are moved last (stored, not compressed). */
function worksheetsLast(bytes: Buffer, maxUnzippedBytes: number): Buffer {
  // unzipSync follows the central directory, so entries sharing one local entry are counted (and allocated) once each.
  let declared = 0;
  const entries = unzipSync(new Uint8Array(bytes), {
    filter: (file) => {
      declared += file.originalSize;
      if (declared > maxUnzippedBytes) throw new ImportFailure('File giải nén quá lớn');
      return true;
    },
  });
  const ordered: Record<string, Uint8Array> = {};
  const names = Object.keys(entries).filter((name) => !name.endsWith('/'));
  for (const name of names) if (!SHEET_ENTRY.test(name)) ordered[name] = entries[name]!;
  for (const name of names.filter((item) => SHEET_ENTRY.test(item)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) ordered[name] = entries[name]!;
  return Buffer.from(zipSync(ordered, { level: 0 }));
}

async function collectRows<K extends string>(file: string, columns: readonly (EntryImportColumn & { key: K })[], maxRows: number): Promise<SheetRowOf<Partial<Record<K, string>>>[]> {
  // Streaming keeps memory flat: the in-memory loader needed ~330 MB of heap for a 50 MB unzipped sheet.
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(file, {
    worksheets: 'emit',
    sharedStrings: 'cache',
    hyperlinks: 'ignore',
    styles: 'ignore',
    entries: 'ignore',
  });
  // exceljs 4.4.0 dereferences the workbook model for every sheet but leaves it unset when workbook.xml
  // is not fully parsed (seen with some writers); the sheet names it supplies are not needed here.
  let model: object = {};
  Object.defineProperty(reader, 'model', { get: () => model, set: (value?: object) => void (model = value ?? model) });
  const rows: SheetRowOf<Partial<Record<K, string>>>[] = [];
  let first = true;
  // Later sheets are drained, not skipped: breaking early would leave exceljs' temp copy of a sheet behind.
  for await (const sheet of reader) {
    if (!first) {
      for await (const row of sheet) void row;
      continue;
    }
    first = false;
    let headerChecked = false;
    let absent = new Set<number>();
    for await (const row of sheet) {
      if (!headerChecked) {
        headerChecked = true;
        absent = assertHeader(row.number === 1 ? row : undefined, columns);
        if (row.number === 1) continue;
      }
      const cells: Partial<Record<K, string>> = {};
      let filled = false;
      columns.forEach((column, i) => {
        const text = absent.has(i) ? '' : cellText(row.getCell(i + 1).value);
        if (text) filled = true;
        cells[column.key] = text;
      });
      if (!filled) continue;
      rows.push({ rowNo: row.number, cells });
      if (rows.length > maxRows) throw new ImportFailure(`File có hơn ${maxRows} dòng dữ liệu`);
    }
    if (!headerChecked) assertHeader(undefined, columns);
  }
  if (first) throw new ImportFailure('File Excel không có trang tính nào');
  return rows;
}

/**
 * Reads the first worksheet of a verified xlsx buffer: header row must match the given columns and
 * fully empty rows are skipped. Stops with ImportFailure once more than maxRows data rows exist.
 */
export async function readSheetRows<K extends string>(bytes: Buffer, columns: readonly (EntryImportColumn & { key: K })[], maxRows: number, maxUnzippedBytes: number): Promise<SheetRowOf<Partial<Record<K, string>>>[]> {
  const dir = await mkdtemp(path.join(tmpdir(), 'kamito-import-'));
  try {
    const file = path.join(dir, 'upload.xlsx');
    await writeFile(file, worksheetsLast(bytes, maxUnzippedBytes));
    return await collectRows(file, columns, maxRows);
  } catch (error) {
    if (error instanceof ImportFailure) throw error;
    throw new ImportFailure('File Excel bị hỏng hoặc không đọc được');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Entries sheet (kind ENTRIES). */
export const readEntryRows = (bytes: Buffer, maxRows: number, maxUnzippedBytes: number): Promise<SheetRow[]> => readSheetRows(bytes, ENTRY_IMPORT_COLUMNS, maxRows, maxUnzippedBytes);
