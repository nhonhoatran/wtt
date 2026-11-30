import type { ConflictException } from '@nestjs/common';

/** Sub-events that already have a draw; counted by the catalogs that sub-events point at. */
export const DRAWN_SUB_EVENTS = { where: { draws: { some: {} } } } as const;

/** True when any `_count` entry (loaded with DRAWN_SUB_EVENTS and friends) is above zero. */
export const isRulesLocked = (row: { _count?: object }): boolean =>
  Object.values(row._count ?? {}).some((count) => typeof count === 'number' && count > 0);

/** Replaces the loaded `_count` with the `rulesLocked` flag the admin forms read. */
export function ruleView<T extends { _count?: object }>({ _count, ...rest }: T): Omit<T, '_count'> & { rulesLocked: boolean } {
  return { ...rest, rulesLocked: isRulesLocked({ _count }) };
}

/** Rejects a locked rule field whose prepared value differs from the stored one. Only keys present in `data` count. */
export function assertRuleFieldsUnchanged(
  data: Record<string, unknown>,
  existing: Record<string, unknown>,
  fields: readonly string[],
  error: (changed: string[]) => ConflictException,
): void {
  const changed = fields.filter((field) => data[field] !== undefined && JSON.stringify(data[field]) !== JSON.stringify(existing[field]));
  if (changed.length > 0) throw error(changed);
}

/** `fields` payload of a 409: every changed key gets the same reason. */
export const lockedFieldErrors = (changed: readonly string[], text: string): Record<string, string> =>
  Object.fromEntries(changed.map((field) => [field, text]));

/** Field text shared by both catalogs. */
export const CATALOG_FIELD_LOCKED_TEXT = 'Đã khóa vì đang dùng ở nội dung đã có bốc thăm';
