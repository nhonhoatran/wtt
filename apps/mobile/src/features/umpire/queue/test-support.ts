import { randomUUID } from 'node:crypto';
import type { AdminLiveState } from '@kamito/shared';
import type { AsyncQueueStorage, QueueOptions, QueuedPoint } from './types';
import { PointQueue } from './controller';

export const state = (change: Partial<AdminLiveState> = {}): AdminLiveState => ({
  mode: 'POINT', status: 'LIVE', version: 1, lastSeq: 0, canEnter: true, decided: false,
  format: { bestOf: 3, pointsPerGame: 11, winBy: 2 }, games: [], recentKeys: [],
  current: { gameNo: 1, score1: 0, score2: 0 }, ...change,
});
export const point = (seq = 0, side: 1 | 2 = 1): QueuedPoint => ({
  clientKey: randomUUID(), expectedSeq: seq, gameNo: 1, action: 'POINT', side,
});
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
export class MemoryStorage implements AsyncQueueStorage {
  values = new Map<string, string>();
  failWrites = false;
  writes = 0;
  async getItem(key: string) { return this.values.get(key) ?? null; }
  async setItem(key: string, value: string) {
    this.writes++;
    if (this.failWrites) throw new Error('disk full');
    this.values.set(key, value);
  }
  async removeItem(key: string) { this.values.delete(key); }
}
export function setup(change: Partial<QueueOptions> = {}) {
  const storage = new MemoryStorage();
  let server = state();
  const sends: QueuedPoint[][] = [];
  const reads: AbortSignal[] = [];
  const transport = {
    async read(signal: AbortSignal) { reads.push(signal); return structuredClone(server); },
    async send(items: readonly QueuedPoint[], _signal: AbortSignal) {
      sends.push(structuredClone([...items]));
      for (const item of items) {
        if (server.recentKeys.includes(item.clientKey)) continue;
        if (item.expectedSeq !== server.lastSeq) throw { statusCode: 409, code: 'POINT_SEQ_CONFLICT', state: server };
        server = { ...server, lastSeq: server.lastSeq + 1, recentKeys: [...server.recentKeys, item.clientKey],
          current: { gameNo: 1, score1: (server.current?.score1 ?? 0) + (item.side === 1 ? 1 : 0),
            score2: (server.current?.score2 ?? 0) + (item.side === 2 ? 1 : 0) } };
      }
      return structuredClone(server);
    },
  };
  const options: QueueOptions = {
    scope: { origin: 'https://dev.vttf.test', userId: randomUUID(), matchId: randomUUID() },
    storage, transport, newKey: randomUUID, autoFlush: false, pollMs: 60_000, ...change,
  };
  const queue = new PointQueue(options);
  return { queue, options, storage, transport, sends, reads, getServer: () => server,
    setServer: (next: AdminLiveState) => { server = next; } };
}
