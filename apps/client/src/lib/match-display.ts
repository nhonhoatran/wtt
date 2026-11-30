import type { PublicTable } from '@kamito/shared';
import { format } from '../i18n/get-dictionary';

/** StatusPill variant per match status. */
export const MATCH_STATUS_PILL = { SCHEDULED: 'scheduled', LIVE: 'live', OFFICIAL: 'official' } as const;

/** Display name of a table, falling back to the localized "Table {code}" template. */
export function tableName(table: PublicTable | null | undefined, template: string): string | null {
  return table ? (table.displayName ?? format(template, { code: table.code })) : null;
}

/** The client's no-value mark (en dash, U+2013), shown when a games total is unknown. */
export const NO_VALUE = '–';

/** "g1{separator}g2", or one NO_VALUE when either total is unknown (never a fake 0). */
export const gamesTotalText = (g1: number | null, g2: number | null, separator: string): string =>
  g1 === null || g2 === null ? NO_VALUE : `${g1}${separator}${g2}`;
