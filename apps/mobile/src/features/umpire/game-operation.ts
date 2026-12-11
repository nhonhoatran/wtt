import { useFocusEffect } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import { useStaffSession } from './session';
import { StaffError } from './staff-api';

class MatchOperation {
  private busy = false;
  private listeners = new Set<() => void>();
  getSnapshot = () => this.busy;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  claim(): boolean {
    if (this.busy) return false;
    this.set(true);
    return true;
  }
  set(busy: boolean) { this.busy = busy; for (const listener of this.listeners) listener(); }
}
const operations = new WeakMap<object, Map<string, MatchOperation>>();
function operationFor(controller: object, id: string): MatchOperation {
  let matches = operations.get(controller);
  if (!matches) { matches = new Map(); operations.set(controller, matches); }
  let operation = matches.get(id);
  if (!operation) { operation = new MatchOperation(); matches.set(id, operation); }
  return operation;
}
/** Sibling GAME/result controls share one lock; navigation and account changes cancel work. */
export function useGameOperation(id: string) {
  const { controller, mode, session } = useStaffSession();
  const focused = useIsFocused();
  const operation = useMemo(() => operationFor(controller, id), [controller, id]);
  const busy = useSyncExternalStore(operation.subscribe, operation.getSnapshot, operation.getSnapshot);
  const abort = useRef<AbortController | null>(null);
  useFocusEffect(useCallback(() => () => abort.current?.abort(), [operation]));
  async function run<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (!focused || mode !== 'ready' || !session || !controller.isCurrent(session.token))
      throw new StaffError(401, 'SESSION_CHECK_REQUIRED');
    if (!operation.claim()) throw new StaffError(409, 'OPERATION_IN_PROGRESS');
    const request = new AbortController();
    abort.current = request;
    try {
      const value = await work(request.signal);
      if (request.signal.aborted) throw new DOMException('Screen left', 'AbortError');
      return value;
    } finally {
      if (abort.current === request) abort.current = null;
      operation.set(false);
    }
  }
  return { busy, run, controller, session, available: mode === 'ready' && focused && Boolean(session) };
}
