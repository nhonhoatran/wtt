import { errorState, failureOf, failurePause } from './reconcile';
import { reconcile } from './reconcile';
import type { QueueStore } from './store';

export async function recordFailure(store: QueueStore, error: unknown, attempted: readonly string[] = []) {
  const failure = failureOf(error);
  if (failure.statusCode === 401) {
    store.update({ problem: 'session', errorCode: failure.code });
    return 'session' as const;
  }
  const pause = failurePause(failure);
  if (pause) {
    const state = errorState(failure);
    const stored = await store.change((old) => {
      const next = state ? reconcile(old, state) : old;
      return { ...next, pause,
        // A MATCH_FINISHED batch rolled back completely: these keys are safe to undo locally.
        sentKeys: pause === 'finished' ? next.sentKeys.filter((key) => !attempted.includes(key)) : next.sentKeys };
    });
    if (stored) store.update({ problem: null, errorCode: failure.code });
    return 'pause' as const;
  }
  if (store.getSnapshot().problem !== 'storage') {
    store.update({ problem: failure.statusCode === 0 ? 'network' : 'server', errorCode: failure.code });
  }
  return 'retry' as const;
}
