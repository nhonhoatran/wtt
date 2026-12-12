import { failureOf, retryDelay } from './reconcile';
import { recordFailure } from './failure';
import { isLiveState } from './storage';
import type { QueueStore } from './store';
import { POINT_BATCH_MAX, type QueueOptions, type QueuedPoint } from './types';

interface SenderHost {
  generation(): number;
  current(generation: number): boolean;
  read(): Promise<boolean>;
  readFailure(): unknown;
  call<T>(run: (signal: AbortSignal) => Promise<T>, timeout: number): Promise<T>;
  unauthorized(): void;
}
export class QueueSender {
  private running: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;
  private retryAt = 0;
  private needsRead = true;
  constructor(private readonly store: QueueStore, private readonly options: QueueOptions, private readonly host: SenderHost) {}
  stop(): void { clearTimeout(this.timer); this.needsRead = true; }
  reconciled(): void { this.needsRead = false; }
  isRunning(): boolean { return this.running !== null; }
  flush = async (): Promise<void> => {
    if (this.running) return this.running;
    const generation = this.host.generation();
    if (!this.host.current(generation)) return;
    if (this.retryAt > Date.now()) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.flush(), this.retryAt - Date.now());
      return;
    }
    const run = this.send(generation);
    this.running = run;
    try { await run; } finally { this.running = null; }
  };
  private async send(generation: number): Promise<void> {
    await this.store.settle();
    while (this.host.current(generation) && this.store.record.items.length) {
      if (this.store.getSnapshot().problem === 'storage') break;
      if (this.needsRead) {
        if (!await this.host.read() || !this.host.current(generation)) {
          if (this.host.current(generation)) this.retry(this.host.readFailure(), generation);
          break;
        }
        this.needsRead = false;
      }
      if (this.store.record.pause || !this.store.record.base?.canEnter) break;
      let batch: QueuedPoint[] = [];
      const persisted = await this.store.change((record) => {
        if (!this.host.current(generation) || record.pause || !record.items.length) return null;
        batch = record.items.slice(0, POINT_BATCH_MAX);
        return { ...record, sentKeys: [...new Set([...record.sentKeys, ...batch.map((i) => i.clientKey)])] };
      });
      if (!persisted || !this.host.current(generation)) break;
      this.store.update({ sending: true });
      try {
        const state = await this.host.call((signal) => this.options.transport.send(batch, signal), 40_000);
        if (!this.host.current(generation)) break;
        if (!isLiveState(state)) throw { statusCode: 502, code: 'INVALID_LIVE_STATE' };
        const saved = await this.store.adopt(state, batch.map((i) => i.clientKey));
        if (!saved) break;
        this.store.update({ problem: null, errorCode: null });
        this.failures = 0;
      } catch (error) {
        if (!this.host.current(generation)) break;
        this.needsRead = true;
        const outcome = await recordFailure(this.store, error, batch.map((i) => i.clientKey));
        if (outcome === 'session') this.host.unauthorized();
        else if (outcome === 'retry') this.retry(error, generation);
        break;
      } finally {
        this.store.update({ sending: false });
      }
    }
  }
  private retry(error: unknown, generation: number): void {
    this.retryAt = Date.now() + retryDelay(this.failures++, failureOf(error));
    clearTimeout(this.timer);
    if (this.host.current(generation)) this.timer = setTimeout(() => void this.flush(), this.retryAt - Date.now());
  }
}
