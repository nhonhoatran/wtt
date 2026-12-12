import { isPlayableScore } from '@kamito/competition-engine';
import type { QueueStore } from './store';
import type { QueuedPoint, QueueOptions, QueueRecord } from './types';
import { QUEUE_MAX_ITEMS } from './types';
import { foldView } from './view';
import { isPoint } from './storage';

const add = (record: QueueRecord, item: QueuedPoint): QueueRecord | null => {
  if (record.items.length >= QUEUE_MAX_ITEMS || !isPoint(item) || record.items.some((i) => i.clientKey === item.clientKey)) return null;
  return { ...record, items: [...record.items, item] };
};
export async function queueTap(store: QueueStore, options: QueueOptions, side: 1 | 2): Promise<boolean> {
  return store.change((record) => {
    if (store.getSnapshot().block !== null || !record.base) return null;
    const view = foldView(record.base, record.items);
    return view.current ? add(record, {
      clientKey: options.newKey(), expectedSeq: view.lastSeq, gameNo: view.current.gameNo, action: 'POINT', side,
    }) : null;
  });
}
export async function queueSet(store: QueueStore, options: QueueOptions, score1: number, score2: number): Promise<boolean> {
  return store.change((record) => {
    const block = store.getSnapshot().block;
    if ((block !== null && block !== 'needs-set') || !record.base) return null;
    const view = foldView(record.base, record.items);
    const game = view.current;
    if (!game || view.uncertain || !isPlayableScore({ score1, score2 }, record.base.format, game.gameNo)) return null;
    return add(record, { clientKey: options.newKey(), expectedSeq: view.lastSeq, gameNo: game.gameNo, action: 'SET', score1, score2 });
  });
}
export async function queueUndo(store: QueueStore, options: QueueOptions): Promise<boolean> {
  return store.change((record) => {
    const block = store.getSnapshot().block;
    if (!record.base || (block !== null && block !== 'decided' && block !== 'finished' && block !== 'queue-full')) return null;
    const view = foldView(record.base, record.items);
    if (view.uncertain || view.lastSeq === 0) return null;
    const last = record.items.at(-1);
    if (last && last.action !== 'UNDO' && !record.sentKeys.includes(last.clientKey)) {
      const items = record.items.slice(0, -1);
      return { ...record, items, pause: items.length ? record.pause : null };
    }
    // A finished queue may contain writes already attempted. Never remove a key that might be saved.
    if (record.pause === 'finished') return null;
    return add(record, { clientKey: options.newKey(), expectedSeq: view.lastSeq,
      gameNo: Math.max(1, view.current?.gameNo ?? view.games.length), action: 'UNDO' });
  });
}
