import type { GameDraft } from './score-draft';

export const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface StoredDraft {
  /** Server version of the match when the draft was typed; a draft is restored only onto the same version. */
  version: number;
  games: GameDraft[];
  savedAt: number;
}

export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type ListableStorage = DraftStorage & Pick<Storage, 'key' | 'length'>;

const KEY_PREFIX = 'kamito.admin.results.draft.';

export const draftKey = (matchId: string) => `${KEY_PREFIX}${matchId}`;

const isGame = (value: unknown): value is GameDraft => {
  const game = value as Partial<GameDraft> | null;
  return typeof game === 'object' && game !== null && typeof game.a === 'string' && typeof game.b === 'string';
};

const isStored = (value: unknown): value is StoredDraft => {
  const stored = value as Partial<StoredDraft> | null;
  return (
    typeof stored === 'object' &&
    stored !== null &&
    Number.isInteger(stored.version) &&
    typeof stored.savedAt === 'number' &&
    Array.isArray(stored.games) &&
    stored.games.every(isGame)
  );
};

const parseJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

/** The browser's storage, or null when it is blocked (private mode, policy). */
export function browserStorage(): ListableStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** A malformed or expired entry is removed and reads as none. Storage that throws reads as none. */
export function readStoredDraft(storage: DraftStorage | null, matchId: string, now = Date.now()): StoredDraft | null {
  try {
    const raw = storage?.getItem(draftKey(matchId));
    if (!raw) return null;
    const parsed = parseJson(raw);
    if (isStored(parsed) && now - parsed.savedAt <= DRAFT_MAX_AGE_MS) return parsed;
    storage?.removeItem(draftKey(matchId));
  } catch {
    // Blocked storage: no stored draft.
  }
  return null;
}

export function writeStoredDraft(storage: DraftStorage | null, matchId: string, version: number, games: readonly GameDraft[], now = Date.now()): void {
  try {
    storage?.setItem(draftKey(matchId), JSON.stringify({ version, games: [...games], savedAt: now } satisfies StoredDraft));
  } catch {
    // Quota or blocked storage: the draft just is not kept.
  }
}

export function clearStoredDraft(storage: DraftStorage | null, matchId: string): void {
  try {
    storage?.removeItem(draftKey(matchId));
  } catch {
    // Blocked storage: nothing to clear.
  }
}

const draftKeys = (storage: ListableStorage): string[] =>
  Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key): key is string => key !== null && key.startsWith(KEY_PREFIX));

/** Drops every stored draft: on explicit sign-out, so the next person at this desk is not offered them. */
export function clearAllStoredDrafts(storage: ListableStorage | null): void {
  try {
    if (storage) for (const key of draftKeys(storage)) storage.removeItem(key);
  } catch {
    // Blocked storage: nothing to clear.
  }
}

/** Drops drafts that are expired or unreadable, including those of matches that are never opened again. */
export function sweepExpiredDrafts(storage: ListableStorage | null, now = Date.now()): void {
  try {
    if (!storage) return;
    for (const key of draftKeys(storage)) readStoredDraft(storage, key.slice(KEY_PREFIX.length), now);
  } catch {
    // Blocked storage: nothing to sweep.
  }
}
