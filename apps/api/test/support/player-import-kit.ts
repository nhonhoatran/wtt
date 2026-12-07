import { PLAYER_IMPORT_COLUMNS, type PlayerImportColumnKey } from '@kamito/shared';
import ExcelJS from 'exceljs';

export type PlayerSheetRow = Partial<Record<PlayerImportColumnKey, string | number>>;

/** Player-only workbook; cells are written as text so CCCDs keep their leading zeros. */
export async function buildPlayersXlsx(rows: PlayerSheetRow[], headers: string[] = PLAYER_IMPORT_COLUMNS.map((column) => column.header)): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Hồ sơ VĐV');
  sheet.addRow(headers);
  for (const row of rows) sheet.addRow(PLAYER_IMPORT_COLUMNS.map((column) => String(row[column.key] ?? '')));
  return Buffer.from(await workbook.xlsx.writeBuffer()) as Buffer;
}
