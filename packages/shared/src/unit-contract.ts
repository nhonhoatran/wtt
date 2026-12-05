import { z } from 'zod';
import { stripDiacritics } from './strip-diacritics.js';

/** Registering units (Đoàn/Tỉnh, Ngành, CLB), the player unit history and the per-entry unit (V2, D2). */

export const UNIT_KINDS = ['PROVINCE', 'SECTOR', 'CLUB'] as const;
export type UnitKind = (typeof UNIT_KINDS)[number];

export const UNIT_KIND_LABELS: Record<UnitKind, string> = {
  PROVINCE: 'Tỉnh/Thành phố',
  SECTOR: 'Ngành',
  CLUB: 'Câu lạc bộ',
};

export const UNIT_ERROR_CODES = ['UNIT_NOT_FOUND', 'UNIT_INACTIVE', 'UNIT_STINT_OVERLAP', 'UNIT_STINT_NOT_FOUND'] as const;
export type UnitErrorCode = (typeof UNIT_ERROR_CODES)[number];

const codeField = z
  .string({ message: 'Nhập mã' })
  .trim()
  .toUpperCase()
  .min(1, 'Nhập mã')
  .max(40, 'Mã tối đa 40 ký tự')
  .regex(/^[A-Z0-9_-]+$/, 'Chỉ dùng chữ in hoa, số, dấu gạch ngang và gạch dưới');
const nameField = z.string({ message: 'Nhập tên' }).trim().min(1, 'Nhập tên').max(120, 'Tên tối đa 120 ký tự');
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Tối đa ${max} ký tự`)
    .transform((value) => value || null)
    .nullable()
    .optional();

/** A real calendar date written YYYY-MM-DD. */
export const isoDateField = z
  .string({ message: 'Nhập ngày' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày dạng YYYY-MM-DD')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, 'Ngày không hợp lệ');

export const createUnitBody = z.object({
  code: codeField,
  name: nameField,
  nameEn: optionalText(120),
  kind: z.enum(UNIT_KINDS, { message: 'Chọn loại đơn vị' }),
  isActive: z.boolean().optional(),
});
export type CreateUnitBody = z.infer<typeof createUnitBody>;

export const updateUnitBody = createUnitBody.partial();
export type UpdateUnitBody = z.infer<typeof updateUnitBody>;

/** A transfer: the new unit from `fromDate`; the open stint, if any, is closed the day before. */
export const playerUnitStintBody = z.object({
  unitId: z.string({ message: 'Chọn đơn vị' }).uuid('Đơn vị không hợp lệ'),
  fromDate: isoDateField,
  note: optionalText(200),
});
export type PlayerUnitStintBody = z.infer<typeof playerUnitStintBody>;

/** Data correction of one stint; `toDate: null` re-opens it. */
export const updatePlayerUnitStintBody = z.object({
  unitId: z.string().uuid('Đơn vị không hợp lệ').optional(),
  fromDate: isoDateField.optional(),
  toDate: isoDateField.nullable().optional(),
  note: optionalText(200),
});
export type UpdatePlayerUnitStintBody = z.infer<typeof updatePlayerUnitStintBody>;

export interface UnitBrief {
  id: string;
  code: string;
  name: string;
  nameEn: string | null;
  kind: UnitKind;
}

export interface PlayerUnitStintView {
  id: string;
  unit: UnitBrief;
  fromDate: string;
  toDate: string | null;
  note: string | null;
}

/** Words that only say what kind of unit a name is; dropped so "CLB Hà Nội" and "Hà Nội" group together. */
const LEADING_NOISE = ['clb', 'cau lac bo', 'club', 'doan', 'tp', 'thanh pho', 'tinh'];

/** Grouping key for free-text club names: no diacritics, lowercase, single spaces, no leading unit-kind words. */
export function normalizeUnitKey(text: string): string {
  let key = stripDiacritics(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  for (let changed = true; changed; ) {
    changed = false;
    for (const noise of LEADING_NOISE) {
      if (key.startsWith(`${noise} `)) {
        key = key.slice(noise.length + 1).trimStart();
        changed = true;
      }
    }
  }
  return key;
}

/** What `Entry.unitId` defaults to; `ambiguous` means a pair from two different units, so BTC must pick one. */
export interface EntryUnitDefault {
  unitId: string | null;
  ambiguous: boolean;
}

export type EntryUnitSource =
  /** Singles or doubles: the current unit of each player (null = no open stint). */
  | { kind: 'players'; playerUnitIds: readonly (string | null)[] }
  /** Team: the unit chosen for the team. */
  | { kind: 'team'; teamUnitId: string | null };

/** Singles take the current unit; a pair takes the shared unit, or the only one it has; two different units are ambiguous. */
export function defaultEntryUnit(source: EntryUnitSource): EntryUnitDefault {
  if (source.kind === 'team') return { unitId: source.teamUnitId, ambiguous: false };
  const distinct = [...new Set(source.playerUnitIds.filter((id): id is string => id !== null))];
  if (distinct.length > 1) return { unitId: null, ambiguous: true };
  return { unitId: distinct[0] ?? null, ambiguous: false };
}
