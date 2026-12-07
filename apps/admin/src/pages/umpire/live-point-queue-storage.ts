// Pure and import-free so node can test it (like match-draft-storage.ts): the phone keeps every tap here until the server has it.

export const QUEUE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** A match has far fewer taps than this; the cap only guards against a runaway loop filling the storage. */
export const QUEUE_MAX_ITEMS = 500;

/** One tap exactly as the API's `livePointItem` takes it. */
export interface QueuedPoint {
  clientKey: string;
  expectedSeq: number;
  gameNo: number;
  action: 'POINT' | 'UNDO' | 'SET';
  side?: 1 | 2;
  score1?: number;
  score2?: number;
}

export type QueueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const QUEUE_PREFIX = 'kamito.admin.umpire.queue.';
const SWAP_PREFIX = 'kamito.admin.umpire.swap.';
const ACTIONS = ['POINT', 'UNDO', 'SET'];

export const queueKey = (matchId: string) => `${QUEUE_PREFIX}${matchId}`;
const swapKey = (matchId: string) => `${SWAP_PREFIX}${matchId}`;

const isItem = (value: unknown): value is QueuedPoint => {
  const item = value as Partial<QueuedPoint> | null;
  return (
    typeof item === 'object' &&
    item !== null &&
    typeof item.clientKey === 'string' &&
    Number.isInteger(item.expectedSeq) &&
    Number.isInteger(item.gameNo) &&
    typeof item.action === 'string' &&
    ACTIONS.includes(item.action)
  );
};

const parseJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

/** A malformed or expired entry is removed and reads as empty. Storage that throws reads as empty. */
export function loadQueue(storage: QueueStorage | null, matchId: string, now = Date.now()): QueuedPoint[] {
  try {
    const raw = storage?.getItem(queueKey(matchId));
    if (!raw) return [];
    const parsed = parseJson(raw) as { items?: unknown; savedAt?: unknown } | null;
    if (parsed && Array.isArray(parsed.items) && parsed.items.every(isItem) && typeof parsed.savedAt === 'number' && now - parsed.savedAt <= QUEUE_MAX_AGE_MS) return parsed.items;
    storage?.removeItem(queueKey(matchId));
  } catch {
    // Blocked storage: nothing was kept.
  }
  return [];
}

export function clearQueue(storage: QueueStorage | null, matchId: string): void {
  try {
    storage?.removeItem(queueKey(matchId));
  } catch {
    // Blocked storage: nothing to clear.
  }
}

/** An empty queue removes the entry; a full or blocked storage just keeps the queue in memory for this visit. */
export function saveQueue(storage: QueueStorage | null, matchId: string, items: readonly QueuedPoint[], now = Date.now()): void {
  if (items.length === 0) return clearQueue(storage, matchId);
  try {
    storage?.setItem(queueKey(matchId), JSON.stringify({ items, savedAt: now }));
  } catch {
    // Quota or blocked storage.
  }
}

/** Adds one tap at the end; a clientKey already queued is not added twice, and a full queue is returned as it is. */
export function appendItem(items: readonly QueuedPoint[], item: QueuedPoint): QueuedPoint[] {
  if (items.length >= QUEUE_MAX_ITEMS || items.some((queued) => queued.clientKey === item.clientKey)) return items as QueuedPoint[];
  return [...items, item];
}

/** Removes the items the server accepted, by clientKey: the queue may have been pruned or grown while the batch was in flight. */
export const dropSent = (items: readonly QueuedPoint[], sent: readonly QueuedPoint[]): QueuedPoint[] => {
  const keys = new Set(sent.map((i) => i.clientKey));
  return items.filter((i) => !keys.has(i.clientKey));
};

/** Side swap is only a display choice, remembered per match on this device. */
export function readSwapped(storage: QueueStorage | null, matchId: string): boolean {
  try {
    return storage?.getItem(swapKey(matchId)) === 'on';
  } catch {
    return false;
  }
}

export function writeSwapped(storage: QueueStorage | null, matchId: string, swapped: boolean): void {
  try {
    if (swapped) storage?.setItem(swapKey(matchId), 'on');
    else storage?.removeItem(swapKey(matchId));
  } catch {
    // Private mode or a full disk: the swap still holds for this visit.
  }
}

/** `crypto.randomUUID` needs a secure context; a phone on a plain-http test URL falls back to random bytes. */
export function newClientKey(): string {
  const webCrypto = globalThis.crypto;
  if (typeof webCrypto?.randomUUID === 'function') return webCrypto.randomUUID();
  const bytes = webCrypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
