import { LIVE_POINT_BATCH_MAX, type AdminLiveState } from '@kamito/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, apiFetch, MATCH_DAY_WRITE_TIMEOUT_MS } from '../../api/http-client';
import { backoffMs, planAfterError, type FailedCall } from './live-point-flush-plan';
import { appendItem, clearQueue, dropSent, loadQueue, newClientKey, saveQueue, type QueuedPoint, type QueueStorage } from './live-point-queue-storage';
import { foldView, pointItem, setItem, tapBlock, undoItem, undoMode } from './live-point-view';
import { useScreenWakeLock } from './use-screen-wake-lock';

const IDLE_REFRESH_MS = 8000;
const OFFLINE_UNDO_NOTICE = 'Cần có mạng để hoàn tác điểm đã gửi. Điểm chưa gửi vẫn hoàn tác được.';

const storage = (): QueueStorage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const failedCall = (error: unknown): FailedCall =>
  error instanceof ApiError ? { statusCode: error.statusCode, code: error.code, message: error.message, state: error.state } : { statusCode: 0, code: 'NETWORK_ERROR', message: 'Không kết nối được máy chủ.' };

/**
 * Point scoring for one match. Every tap is stored on the phone first, then sent in order (one request at a time, up to 50 items);
 * the screen shows the server state with the queue applied by the engine's own reducer, so it never waits for the network.
 * A conflict drops the queue (taps are never rebased onto a new score) and shows the server's numbers.
 */
export function useLivePointQueue(matchId: string) {
  const [server, setServerState] = useState<AdminLiveState | null>(null);
  const [queue, setQueueState] = useState<QueuedPoint[]>(() => loadQueue(storage(), matchId));
  const [sending, setSending] = useState(false);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const serverRef = useRef(server);
  const queueRef = useRef(queue);
  const inFlight = useRef(0);
  const failures = useRef(0);
  const offlineRef = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const alive = useRef(true);

  const setServer = (next: AdminLiveState) => {
    serverRef.current = next;
    setServerState(next);
    setLoadError(null);
  };
  const setQueue = (next: QueuedPoint[]) => {
    queueRef.current = next;
    if (next.length === 0) clearQueue(storage(), matchId);
    else saveQueue(storage(), matchId, next);
    setQueueState(next);
  };
  const markOffline = (value: boolean) => {
    offlineRef.current = value;
    setOffline(value);
  };

  const refresh = useCallback(
    async (background: boolean) => {
      try {
        const { data } = await apiFetch<{ data: AdminLiveState }>(`/admin/matches/${encodeURIComponent(matchId)}/live`, { background });
        // A background read that started before a send landed must not bring older numbers back.
        const stale = background && (inFlight.current > 0 || queueRef.current.length > 0 || data.lastSeq < (serverRef.current?.lastSeq ?? 0));
        if (alive.current && !stale) setServer(data);
        if (alive.current) markOffline(false);
      } catch (error) {
        if (alive.current && !serverRef.current) setLoadError(error instanceof Error ? error.message : 'Không tải được trận');
      }
    },
    [matchId],
  );

  const flush = useCallback(async () => {
    if (inFlight.current > 0) return;
    clearTimeout(timer.current);
    while (alive.current && queueRef.current.length > 0) {
      const batch = queueRef.current.slice(0, LIVE_POINT_BATCH_MAX);
      inFlight.current = batch.length;
      setSending(true);
      try {
        const { data } = await apiFetch<{ data: AdminLiveState }>(`/admin/matches/${encodeURIComponent(matchId)}/points`, { method: 'POST', body: { items: batch }, timeoutMs: MATCH_DAY_WRITE_TIMEOUT_MS });
        inFlight.current = 0;
        failures.current = 0;
        markOffline(false);
        setQueue(dropSent(queueRef.current, batch.length));
        setServer(data);
      } catch (error) {
        inFlight.current = 0;
        const failed = failedCall(error);
        const outcome = planAfterError(failed, queueRef.current.length);
        if (outcome.kind === 'retry') {
          markOffline(failed.statusCode === 0 || failed.statusCode >= 500);
          timer.current = setTimeout(() => void flush(), backoffMs(failures.current));
          failures.current += 1;
        } else {
          failures.current = 0;
          markOffline(false);
          setQueue([]);
          setNotice(outcome.notice);
          if (outcome.state) setServer(outcome.state);
          else void refresh(false);
        }
        break;
      }
    }
    setSending(false);
  }, [matchId, refresh]);

  const enqueue = (item: QueuedPoint | null) => {
    if (!item) return;
    setQueue(appendItem(queueRef.current, item));
    void flush();
  };
  const currentView = () => (serverRef.current ? foldView(serverRef.current, queueRef.current) : null);

  const tap = (side: 1 | 2) => {
    const state = serverRef.current;
    const view = currentView();
    if (state && view && tapBlock(state, view) === null) enqueue(pointItem(view, side, newClientKey()));
  };
  const setGame = (score1: number, score2: number) => {
    const view = currentView();
    if (view && !view.uncertain) enqueue(setItem(view, score1, score2, newClientKey()));
  };
  const undo = () => {
    const view = currentView();
    if (!view || view.uncertain) return;
    if (undoMode(queueRef.current, inFlight.current) === 'remove-last') return setQueue(queueRef.current.slice(0, -1));
    if (offlineRef.current && queueRef.current.length === 0) return setNotice(OFFLINE_UNDO_NOTICE);
    enqueue(undoItem(view, newClientKey()));
  };

  useEffect(() => {
    alive.current = true;
    void (queueRef.current.length > 0 ? flush().then(() => (serverRef.current ? undefined : refresh(false))) : refresh(false));
    const wake = () => {
      clearTimeout(timer.current);
      failures.current = 0;
      void (queueRef.current.length > 0 ? flush() : refresh(true));
    };
    const onVisible = () => document.hidden || wake();
    const idle = setInterval(() => {
      if (!document.hidden && inFlight.current === 0 && queueRef.current.length === 0) void refresh(true);
    }, IDLE_REFRESH_MS);
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
      clearInterval(idle);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [flush, refresh]);
  useScreenWakeLock();

  const view = useMemo(() => (server ? foldView(server, queue) : null), [server, queue]);
  const block = server && view ? tapBlock(server, view) : null;
  return {
    server,
    view,
    block,
    queued: queue.length,
    unsentCount: () => queueRef.current.length,
    sending,
    offline,
    notice,
    dismissNotice: () => setNotice(null),
    loadError,
    reload: () => refresh(false),
    tap,
    undo,
    setGame,
  };
}
