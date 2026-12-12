import type { AdminLiveState } from '@kamito/shared';
import { emptyRecord, loadRecord, queueKey } from './storage';
import { foldView } from './view';
import { reconcile } from './reconcile';
import { QUEUE_MAX_ITEMS, type QueueOptions, type QueueBlock, type QueueRecord, type QueueSnapshot } from './types';

type Flags = Pick<QueueSnapshot, 'active' | 'loading' | 'sending' | 'problem' | 'errorCode'>;
// Native storage may finish a write after blur. The next screen must hydrate after it commits.
const scopedOperations = new Map<string, Promise<unknown>>();
/** Serialises durable mutations so an ACK cannot erase a tap saved while its request was in flight. */
export class QueueStore {
  record = emptyRecord();
  readonly key: string;
  loaded = false;
  private listeners = new Set<() => void>();
  private flags: Flags = { active: false, loading: false, sending: false, problem: null, errorCode: null };
  private snapshot!: QueueSnapshot;
  constructor(private readonly options: QueueOptions) { this.key = queueKey(options.scope); this.emit(); }
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = (): QueueSnapshot => this.snapshot;
  settle = () => scopedOperations.get(this.key) ?? Promise.resolve();
  private run<T>(work: () => Promise<T>): Promise<T> {
    const next = this.settle().then(work);
    const settled = next.catch(() => undefined);
    scopedOperations.set(this.key, settled);
    void settled.then(() => { if (scopedOperations.get(this.key) === settled) scopedOperations.delete(this.key); });
    return next;
  }
  async hydrate(): Promise<void> {
    await this.run(async () => {
      this.loaded = false;
      try {
        this.record = await loadRecord(this.options.storage, this.key);
        this.loaded = true;
        if (this.flags.problem === 'storage') this.update({ problem: null, errorCode: null });
      } catch {
        this.update({ problem: 'storage', errorCode: 'QUEUE_STORAGE_ERROR' });
      }
      this.emit();
    });
  }
  /** A failed write blocks both optimistic points and transport; no memory-only fallback. */
  async change(change: (record: QueueRecord) => QueueRecord | null): Promise<boolean> {
    return this.run(async () => {
      if (!this.loaded) return false;
      const next = change(this.record);
      if (next === null || next === this.record) return false;
      try {
        await this.options.storage.setItem(this.key, JSON.stringify(next));
        this.record = next;
        if (this.flags.problem === 'storage') this.update({ problem: null, errorCode: null });
        this.emit();
        return true;
      } catch {
        this.update({ problem: 'storage', errorCode: 'QUEUE_STORAGE_ERROR' });
        return false;
      }
    });
  }
  adopt(state: AdminLiveState, ackKeys: readonly string[] = []): Promise<boolean> {
    return this.change((record) => reconcile(record, state, ackKeys));
  }
  async discard(): Promise<boolean> {
    return this.run(async () => {
      try {
        const next = { ...emptyRecord(), base: this.record.base };
        await this.options.storage.setItem(this.key, JSON.stringify(next));
        this.record = next;
        this.loaded = true;
        this.update({ problem: null, errorCode: null });
        return true;
      } catch {
        this.update({ problem: 'storage', errorCode: 'QUEUE_STORAGE_ERROR' });
        return false;
      }
    });
  }
  update(flags: Partial<Flags>): void { Object.assign(this.flags, flags); this.emit(); }
  private emit(): void {
    const { base, items, pause } = this.record;
    const view = base ? foldView(base, pause && pause !== 'finished' ? [] : items) : null;
    let block: QueueBlock | null = null;
    if (this.flags.problem === 'storage' || this.flags.problem === 'session' || this.flags.problem === 'owner') block = this.flags.problem;
    else if (pause) block = pause;
    else if (!this.flags.active) block = 'inactive';
    else if (!base || !this.loaded) block = 'loading';
    else if (!base.canEnter || base.mode !== 'POINT' || base.status === 'OFFICIAL') block = 'closed';
    else if (view?.uncertain) block = 'uncertain';
    else if (view?.decided) block = 'decided';
    else if (base.lockedAfterFinish && base.finishedAt) block = 'finished';
    else if (view?.needsSet) block = 'needs-set';
    else if (items.length >= QUEUE_MAX_ITEMS) block = 'queue-full';
    this.snapshot = {
      ...this.flags, server: base, view, queue: items, pending: items.length,
      points: items.filter((item) => item.action === 'POINT').length,
      held: pause === 'finished' ? items.length : 0, block,
    };
    for (const listener of this.listeners) listener();
  }
}
