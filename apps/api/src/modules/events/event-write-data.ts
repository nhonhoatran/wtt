import type { Prisma } from '@kamito/db';
import { sanitizeRichHtmlOrNull } from '../../common/html/sanitize-rich-html.js';
import { formatDateOnly, parseDateOnly } from './date-only.js';
import type { UpdateEventBody } from './event-dtos.js';
import { assignQuestionIds } from './registration-question-ids.js';
import { reconvertWindow, WINDOW_COLUMN_KEYS, windowColumns, type WindowColumns } from './event-registration-window.js';

export type EventFields = Partial<Omit<Prisma.EventUncheckedCreateInput, 'id'>>;

/** `timezone` is the effective one (body or stored); `current` (update only) enables the wall-clock-keeping window re-conversion. */
interface EventFieldsContext {
  timezone: string;
  current?: WindowColumns & { timezone: string };
  /** Question ids this event may keep (stored or already answered); anything else in a saved list gets a fresh id. */
  issuedQuestionIds?: ReadonlySet<string>;
}

/** Request body -> column values: dates parsed, rich text sanitized, window wall clock -> UTC, omitted keys dropped. */
export function toEventFields(body: UpdateEventBody, { timezone, current, issuedQuestionIds = new Set() }: EventFieldsContext): EventFields {
  const { startDate, endDate, infoBody, infoBodyEn, registrationWindow, registrationQuestions, ...rest } = body;
  const fields: EventFields = { ...rest };
  const window =
    registrationWindow !== undefined
      ? windowColumns(registrationWindow, timezone)
      : current
        ? reconvertWindow(current, current.timezone, timezone)
        : null;
  if (window) Object.assign(fields, window);
  if (startDate) fields.startDate = parseDateOnly(startDate);
  if (endDate) fields.endDate = parseDateOnly(endDate);
  if (registrationQuestions !== undefined) fields.registrationQuestions = assignQuestionIds(registrationQuestions, issuedQuestionIds);
  if (infoBody !== undefined) fields.infoBody = sanitizeRichHtmlOrNull(infoBody);
  if (infoBodyEn !== undefined) fields.infoBodyEn = sanitizeRichHtmlOrNull(infoBodyEn);
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as EventFields;
}

const INSTANT_KEYS = new Set<string>(WINDOW_COLUMN_KEYS);

/** JSON columns compare by value with sorted keys: jsonb returns keys in its own order. */
const canonicalJson = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : item,
  );

/** Date columns compare by calendar day; the window instants by full timestamp (a same-day edit must register); JSON by value. */
const shown = (value: unknown, key: string): unknown =>
  value instanceof Date ? (INSTANT_KEYS.has(key) ? value.toISOString() : formatDateOnly(value)) : value;

const sameValue = (a: unknown, b: unknown, key: string): boolean => {
  const [left, right] = [shown(a, key), shown(b, key)];
  return left !== null && typeof left === 'object' ? canonicalJson(left) === canonicalJson(right) : left === right;
};

/** Only the keys whose value differs from the stored row, as audit before/after. */
export function diffEventFields(current: Record<string, unknown>, fields: EventFields) {
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (sameValue(current[key], value, key)) continue;
    before[key] = shown(current[key], key);
    after[key] = shown(value, key);
  }
  return Object.keys(after).length ? { before, after } : null;
}
