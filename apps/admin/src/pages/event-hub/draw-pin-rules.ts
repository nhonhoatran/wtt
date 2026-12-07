import type { ApiError } from '../../api/http-client';
import type { BracketData, DrawPreviewBody, GroupsData, SeedPin } from './draw-types';

/** What the wizard knows of a pinned entry: from the draft being redrawn, or from the rows of the seeds step. */
export interface PinEntry {
  id: string;
  seed: number | null;
  name: string;
}

/** The numbers a pin has to fit: MAIN seeds 1..seedCount; GROUP the first groupCount groups (A, B, …). Null = not known yet. */
export interface PinLimits {
  seedCount?: number | null;
  groupCount?: number | null;
}

/**
 * Pins that still fit after the params changed, so the preview is never sent a pin the step cannot clear.
 * A position pin whose entry is not known yet is kept: the API still checks it.
 */
export function keepFittingPins(pins: SeedPin[], limits: PinLimits, entryOf: (id: string) => PinEntry | undefined): SeedPin[] {
  return pins.filter((pin) => {
    if ('group' in pin) return limits.groupCount == null || pin.group.charCodeAt(0) - 'A'.charCodeAt(0) < limits.groupCount;
    const entry = entryOf(pin.entryId);
    if (limits.seedCount == null || !entry) return true;
    return entry.seed != null && entry.seed <= limits.seedCount;
  });
}

/** The pinned entries of a draft, read from its bracket or group members. */
export function draftPinEntries(draft: Partial<BracketData & GroupsData>): PinEntry[] {
  const pinned = new Set((draft.pins ?? []).map((pin) => pin.entryId));
  const briefs = [...(draft.positions ?? []).map((position) => position.entry), ...(draft.groups ?? []).flatMap((group) => group.members.map((member) => member.entry))];
  return briefs.flatMap((brief) => (brief && pinned.has(brief.id) ? [{ id: brief.id, seed: brief.seed, name: brief.displayName }] : []));
}

/** Pins the wizard dropped without the user clearing them; `seedCountReset` when a redraw also gave up the draft's seed count. */
export interface DroppedPins {
  entryIds: string[];
  seedCountReset: boolean;
}

/** The notice for dropped pins: their players when all are known, e.g. "Đã bỏ ghim của An, Cường vì không còn hợp lệ với thông số mới." */
export function pinsDroppedText(dropped: DroppedPins, entryOf: (id: string) => PinEntry | undefined): string {
  const names = dropped.entryIds.map((id) => entryOf(id)?.name);
  const known = names.length > 0 && names.every((name): name is string => Boolean(name));
  const head = known ? `Đã bỏ ghim của ${names.join(', ')} vì không còn hợp lệ với thông số mới.` : 'Đã bỏ các ghim không còn hợp lệ.';
  return dropped.seedCountReset ? `${head} Số hạt giống trở về mặc định.` : head;
}

// Structural check (not instanceof): extensionless imports of the transport do not load under plain Node unit tests.
const isApiError = (error: unknown): error is ApiError => error instanceof Error && 'statusCode' in error && 'code' in error;

/**
 * The entries whose pins a preview refused (INVALID_PIN): those named in `fields["pins.<i>"]` of the pins sent, or every
 * pin sent when no field names one. Null for any other failure, or when nothing was pinned.
 */
export function refusedPinIds(failure: unknown, pins: readonly SeedPin[] | null | undefined): Set<string> | null {
  if (!isApiError(failure) || failure.code !== 'INVALID_PIN' || !pins?.length) return null;
  const named = Object.keys(failure.errors ?? {}).flatMap((key) => (key.startsWith('pins.') ? [pins[Number(key.slice('pins.'.length))]?.entryId] : []));
  const ids = named.filter((id): id is string => id != null);
  return new Set(ids.length > 0 ? ids : pins.map((pin) => pin.entryId));
}

/**
 * The preview to send again after `refused` lost pins (INVALID_PIN): the newest body still waiting for the debounce (an edit made
 * while the refused one was in flight), else the refused body, without the refused pins. Null for any other failure.
 * The retry never carries a refused pin, so each refusal leaves fewer pins to send.
 */
export function retryWithoutRefusedPins(failure: unknown, refused: DrawPreviewBody, newest: DrawPreviewBody | null): { entryIds: Set<string>; body: DrawPreviewBody } | null {
  const entryIds = refusedPinIds(failure, refused.pins);
  if (!entryIds) return null;
  const { pins, ...rest } = newest ?? refused;
  const kept = (pins ?? []).filter((pin) => !entryIds.has(pin.entryId));
  return { entryIds, body: kept.length > 0 ? { ...rest, pins: kept } : rest };
}

/**
 * A refused pin list names each bad pin ("pins.<i>" of the pins sent); the text names the player of that pin,
 * e.g. "Có hạt giống được ghim không hợp lệ. Ghim của An: Vị trí ngoài nhánh (1–8)."
 */
export function drawErrorText(failure: unknown, fallback: string, pins?: readonly SeedPin[], entryOf?: (id: string) => PinEntry | undefined): string {
  if (!isApiError(failure)) return fallback;
  const pinFields = Object.entries(failure.errors ?? {}).filter(([key]) => key.startsWith('pins.'));
  if (pinFields.length === 0) return failure.message;
  const lines = pinFields.map(([key, text]) => {
    const index = Number(key.slice('pins.'.length));
    const pin = pins?.[index];
    const name = pin && entryOf?.(pin.entryId)?.name;
    return `${name ? `Ghim của ${name}` : `Ghim thứ ${index + 1}`}: ${text}.`;
  });
  return [failure.message, ...lines].join(' ');
}
