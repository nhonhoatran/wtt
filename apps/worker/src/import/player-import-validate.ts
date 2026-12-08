import { PLAYER_IMPORT_COLUMNS } from '@kamito/shared';
import type { ImportDeps } from './import-deps.js';
import type { PersistableRow } from './import-row-types.js';
import { loadPlayerImportContext } from './player-import-context.js';
import { PlayerRowEvaluator } from './player-row-evaluator.js';
import { readSheetRows } from './xlsx-row-reader.js';

/** Classifies every row of a player-only workbook; plaintext CCCD, birth date, phone and email stay in memory. */
export async function evaluatePlayerImport(deps: ImportDeps, bytes: Buffer, limits: { maxRows: number; maxUnzippedBytes: number }, now: Date): Promise<PersistableRow[]> {
  const sheetRows = await readSheetRows(bytes, PLAYER_IMPORT_COLUMNS, limits.maxRows, limits.maxUnzippedBytes);
  const context = await loadPlayerImportContext(deps.prisma, sheetRows.map((row) => row.cells), deps.identityKeys ?? null, now);
  const evaluator = new PlayerRowEvaluator(context);
  return sheetRows.map((row) => evaluator.evaluate(row.rowNo, row.cells).row);
}
