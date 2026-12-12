import { queueSet, queueTap, queueUndo } from './actions';
import { recordFailure } from './failure';
import { isLiveState } from './storage';
import { QueueStore } from './store';
import { QueueSender } from './sender';
import type { QueueOptions } from './types';
export type { AsyncQueueStorage, QueueBlock, QueueOptions, QueueProblem, QueueScope, QueueSnapshot, QueueTransport, QueueView } from './types';

const owners = new Map<string, PointQueue>();
/** A focused, foreground screen owns one scoped queue. Native lifecycle/session gates call start/stop. */
export class PointQueue {
  private readonly store: QueueStore;
  private readonly sender: QueueSender;
  private active = false;
  private epoch = 0;
  private requests = new Set<AbortController>();
  private poll: ReturnType<typeof setTimeout> | undefined;
  private reading: Promise<boolean> | null = null;
  private lastReadError: unknown;
  constructor(private readonly options: QueueOptions) {
    this.store = new QueueStore(options);
    this.sender = new QueueSender(this.store, options, {
      generation: () => this.epoch,
      current: (generation) => this.current(generation),
      read: () => this.read(), call: (run, timeout) => this.call(run, timeout),
      readFailure: () => this.lastReadError,
      unauthorized: () => this.stop(),
    });
  }
  subscribe = (listener: () => void) => this.store.subscribe(listener);
  getSnapshot = () => this.store.getSnapshot();
  async start(): Promise<void> {
    if (this.active) return;
    if (this.options.isCurrent && !this.options.isCurrent()) {
      this.store.update({ problem: 'session' });
      return;
    }
    const owner = owners.get(this.store.key);
    if (owner && owner !== this) { this.store.update({ problem: 'owner' }); return; }
    owners.set(this.store.key, this);
    this.active = true;
    this.epoch++;
    const generation = this.epoch;
    this.store.update({ active: true, loading: true, problem: null, errorCode: null });
    await this.store.hydrate();
    if (!this.current(generation)) return;
    const loaded = await this.read();
    if (loaded && this.options.autoFlush !== false) void this.sender.flush();
    this.schedulePoll();
  }
  stop(): void {
    this.active = false;
    this.epoch++;
    clearTimeout(this.poll);
    this.sender.stop();
    for (const request of this.requests) request.abort();
    this.requests.clear();
    this.reading = null;
    if (owners.get(this.store.key) === this) owners.delete(this.store.key);
    this.store.update({ active: false, loading: false, sending: false });
  }
  private current(generation = this.epoch): boolean {
    if (generation !== this.epoch || !this.active) return false;
    if (this.options.isCurrent && !this.options.isCurrent()) {
      this.store.update({ problem: 'session' });
      this.stop();
      return false;
    }
    return owners.get(this.store.key) === this;
  }
  private async call<T>(run: (signal: AbortSignal) => Promise<T>, timeout: number): Promise<T> {
    const controller = new AbortController();
    this.requests.add(controller);
    const deadline = setTimeout(() => controller.abort(), timeout);
    try { return await run(controller.signal); }
    finally { clearTimeout(deadline); this.requests.delete(controller); }
  }
  private async read(): Promise<boolean> {
    if (this.reading) return this.reading;
    const generation = this.epoch;
    if (!this.current(generation)) return false;
    const work = async () => {
      try {
        const state = await this.call((signal) => this.options.transport.read(signal), 10_000);
        if (!this.current(generation)) return false;
        if (!isLiveState(state)) throw { statusCode: 502, code: 'INVALID_LIVE_STATE' };
        const saved = await this.store.adopt(state);
        if (!saved) return false;
        this.sender.reconciled();
        this.lastReadError = undefined;
        this.store.update({ problem: null, errorCode: null });
        return true;
      } catch (error) {
        if (!this.current(generation)) return false;
        this.lastReadError = error;
        if (await recordFailure(this.store, error) === 'session') this.stop();
        return false;
      } finally { if (this.current(generation)) this.store.update({ loading: false }); }
    };
    const pending = work();
    this.reading = pending;
    try { return await pending; } finally { if (this.reading === pending) this.reading = null; }
  }
  async reload(): Promise<boolean> {
    if (!this.current()) return false;
    if (!this.store.loaded) await this.store.hydrate();
    if (!this.current()) return false;
    const loaded = await this.read();
    if (loaded && this.options.autoFlush !== false) void this.sender.flush();
    return loaded;
  }
  flush = () => this.sender.flush();
  async tap(side: 1 | 2): Promise<boolean> { return this.after(await this.mutate(() => queueTap(this.store, this.options, side))); }
  async setGame(score1: number, score2: number): Promise<boolean> {
    return this.after(await this.mutate(() => queueSet(this.store, this.options, score1, score2)));
  }
  async undo(): Promise<boolean> { return this.after(await this.mutate(() => queueUndo(this.store, this.options))); }
  private async mutate(run: () => Promise<boolean>): Promise<boolean> { return this.current() ? run() : false; }
  private after(changed: boolean): boolean {
    if (changed && this.current() && this.options.autoFlush !== false) void this.sender.flush();
    return changed;
  }
  async discard(): Promise<boolean> {
    if (!this.current() || this.sender.isRunning()) return false;
    const cleared = await this.store.discard();
    if (cleared) await this.read();
    return cleared;
  }
  private schedulePoll(): void {
    clearTimeout(this.poll);
    if (!this.current()) return;
    this.poll = setTimeout(async () => {
      if (this.current()) {
        // A GET must not race a batch response; pending retry reconciliation is owned by the sender.
        if (!this.sender.isRunning()) await this.reload();
        this.schedulePoll();
      }
    }, Math.max(1_000, this.options.pollMs ?? 5_000));
  }
}
