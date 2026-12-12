import type { AdminLiveState, LivePointItem } from '@kamito/shared';
import type { GameScore } from '@kamito/competition-engine';

export type QueuedPoint = LivePointItem;
export interface QueueScope {
  origin: string;
  userId: string;
  matchId: string;
}
export interface AsyncQueueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}
export interface QueueTransport {
  read(signal: AbortSignal): Promise<AdminLiveState>;
  send(items: readonly QueuedPoint[], signal: AbortSignal): Promise<AdminLiveState>;
}
export type QueuePause = 'conflict' | 'finished' | 'denied' | 'invalid';
export type QueueBlock = QueuePause | 'inactive' | 'loading' | 'storage' | 'session' | 'owner'
  | 'closed' | 'decided' | 'needs-set' | 'uncertain' | 'queue-full';
export type QueueProblem = 'network' | 'server' | 'storage' | 'session' | 'owner' | null;
export interface QueueView {
  games: GameScore[];
  current: AdminLiveState['current'];
  lastSeq: number;
  decided: boolean;
  uncertain: boolean;
  needsSet: boolean;
  gamesWon: [number, number];
}
export interface QueueRecord {
  schema: 1;
  items: QueuedPoint[];
  sentKeys: string[];
  base: AdminLiveState | null;
  pause: QueuePause | null;
}
export interface QueueSnapshot {
  server: AdminLiveState | null;
  view: QueueView | null;
  queue: readonly QueuedPoint[];
  pending: number;
  points: number;
  held: number;
  sending: boolean;
  loading: boolean;
  active: boolean;
  block: QueueBlock | null;
  problem: QueueProblem;
  errorCode: string | null;
}
export interface QueueOptions {
  scope: QueueScope;
  storage: AsyncQueueStorage;
  transport: QueueTransport;
  newKey: () => string;
  /** Must become false immediately when the signed-in account/origin changes. */
  isCurrent?: () => boolean;
  pollMs?: number;
  autoFlush?: boolean;
}
export interface QueueFailure {
  statusCode?: number;
  status?: number;
  code?: string;
  state?: unknown;
  retryAfterSeconds?: number;
  retryAfterMs?: number;
}
export const QUEUE_MAX_ITEMS = 500;
export const POINT_BATCH_MAX = 50;
