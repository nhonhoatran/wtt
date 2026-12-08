import { LIVE_POINT_BATCH_MAX, type AdminLiveState } from '@kamito/shared';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ApiError, apiFetch, MATCH_DAY_WRITE_TIMEOUT_MS } from '../../api/http-client';
import { isOlder, isStopStatus, planAfterError, retryDelayMs } from './live-point-flush-plan';
import { appendItem, clearQueue, dropSent, loadQueue, newClientKey, saveQueue, type QueuedPoint } from './live-point-queue-storage';
import { BLOCK_TEXT, foldView, heldCount, pointItem, pruneApplied, setItem, tapBlock, undoHeld, undoItem, undoMode } from './live-point-view';
import { extraOf, failedCall, HELD_UNDO_NOTICE, OFFLINE_UNDO_NOTICE, storage } from './live-point-queue-helpers';
import { useLivePointWake } from './use-live-point-wake';
import { useScreenWakeLock } from './use-screen-wake-lock';

/**
 * Point scoring for one match. Every tap is stored on the phone first, then sent in order (one request at a time, up to 50 items);
 * the screen shows the server state with the queue applied by the engine's own reducer, so it never waits for the network.
 * Items the server lists in `recentKeys` count as done. A conflict drops the queue (taps are never rebased onto a new score);
 * a refusal because the match is finished only holds it (`held`): nothing is sent until the finish is cancelled or the taps are discarded.
 */
export function useLivePointQueue(matchId: string) {
  const [server, setServerState] = useState<AdminLiveState | null>(null);
  const [queue, setQueueState] = useState<QueuedPoint[]>(() => loadQueue(storage(), matchId));
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<'network' | 'server' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  const [held, setHeldState] = useState(false);
  const serverRef = useRef(server);
  const queueRef = useRef(queue);
  /** Keys that were ever put on the wire (or restored after a reload): they may be on the server whatever the answer was. */
  const sentKeys = useRef(new Set(queue.map((item) => item.clientKey)));
  const inFlight = useRef(0);
  const failures = useRef(0);
  const retryPending = useRef(false);
  const stoppedRef = useRef(false);
  const heldRef = useRef(false);
  /** Set after `flush` exists: lets `adopt` start sending when a read shows the finish was cancelled. */
  const resume = useRef(() => {});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const alive = useRef(true);

  const setHeld = (value: boolean) => ((heldRef.current = value), setHeldState(value));
  const releaseHeld = (send: boolean) => (setHeld(false), send && resume.current());
  const setQueue = (next: QueuedPoint[]) => {
    queueRef.current = next;
    if (next.length === 0) clearQueue(storage(), matchId);
    else saveQueue(storage(), matchId, next);
    setQueueState(next);
    // Nothing real left to hold (emptied, or only undos of taps the server has, which it accepts while finished): send what is left.
    if (heldRef.current && heldCount(next) === 0) return releaseHeld(next.length > 0);
  };
  /** The newest answer wins; one the phone is already past is ignored unless the server just said so itself. */
  const adopt = (next: AdminLiveState, force = false) => {
    if (!force && isOlder(next, serverRef.current)) return;
    serverRef.current = next;
    setServerState(next);
    setLoadError(null);
    setQueue(pruneApplied(queueRef.current, next));
    // The finish was cancelled (here, at the desk or on another device): the held taps go out in order.
    // Also when the lock setting was switched off.
    if (heldRef.current && (!next.finishedAt || !next.lockedAfterFinish)) releaseHeld(true);
  };
  const stop = (message: string) => {
    stoppedRef.current = true;
    setStopped(true);
    setNotice(message);
  };

  const refresh = useCallback(
    async (background: boolean) => {
      try {
        const { data } = await apiFetch<{ data: AdminLiveState }>(`/admin/matches/${encodeURIComponent(matchId)}/live`, { background });
        // A background read that started before a send landed must not bring older numbers back.
        if (!alive.current || (background && (inFlight.current > 0 || (queueRef.current.length > 0 && !heldRef.current)))) return;
        adopt(data);
        setProblem(null);
      } catch (error) {
        if (!alive.current) return;
        if (error instanceof ApiError && isStopStatus(error.statusCode, error.code)) stop(error.message);
        if (!serverRef.current) setLoadError(error instanceof Error ? error.message : 'Không tải được trận');
      }
    },
    [matchId],
  );

  const flush = useCallback(async () => {
    if (inFlight.current > 0 || heldRef.current) return;
    clearTimeout(timer.current);
    retryPending.current = false;
    while (alive.current && queueRef.current.length > 0) {
      const batch = queueRef.current.slice(0, LIVE_POINT_BATCH_MAX);
      inFlight.current = batch.length;
      for (const item of batch) sentKeys.current.add(item.clientKey);
      setSending(true);
      try {
        const { data } = await apiFetch<{ data: AdminLiveState }>(`/admin/matches/${encodeURIComponent(matchId)}/points`, { method: 'POST', body: { items: batch }, timeoutMs: MATCH_DAY_WRITE_TIMEOUT_MS });
        inFlight.current = 0;
        failures.current = 0;
        setProblem(null);
        setQueue(dropSent(queueRef.current, batch));
        adopt(data);
      } catch (error) {
        inFlight.current = 0;
        const failed = failedCall(error);
        const outcome = planAfterError(failed, queueRef.current, new Set(batch.map((item) => item.clientKey)));
        if (outcome.kind === 'retry') {
          setProblem(failed.statusCode === 0 ? 'network' : 'server');
          retryPending.current = true;
          timer.current = setTimeout(() => void flush(), retryDelayMs(failures.current, failed.retryAfterSeconds));
          failures.current += 1;
          break;
        }
        failures.current = 0;
        setProblem(null);
        if (outcome.kind === 'hold') {
          // The server refused the whole batch, so none of it is on the server: an undo of a held tap is a local removal again.
          for (const item of queueRef.current) sentKeys.current.delete(item.clientKey);
          if (outcome.state) adopt(outcome.state, true);
          else void refresh(false);
          if (heldCount(queueRef.current) > 0) setHeld(true);
          else if (queueRef.current.length > 0) continue;
          break;
        }
        setNotice(outcome.notice);
        if (outcome.kind === 'trim') {
          setQueue(queueRef.current.slice(0, outcome.keep));
          continue;
        }
        setQueue([]);
        if (outcome.kind === 'stop') stop(outcome.notice);
        if (outcome.state) adopt(outcome.state, true);
        else void refresh(false);
        break;
      }
    }
    setSending(false);
  }, [matchId, refresh]);
  resume.current = () => void flush();

  const enqueue = (item: QueuedPoint | null) => {
    if (!item || stoppedRef.current) return;
    if (extraOf(false, queueRef.current.length)) return setNotice(BLOCK_TEXT['queue-full']);
    setQueue(appendItem(queueRef.current, item));
    // While a retry timer runs the taps only wait: the back-off (and a 429 Retry-After) is not skipped by a tap.
    if (!retryPending.current && !heldRef.current) void flush();
  };
  const discardHeld = () => {
    setQueue([]);
    void refresh(false);
  };
  const currentView = () => (serverRef.current ? foldView(serverRef.current, queueRef.current) : null);

  const tap = (side: 1 | 2) => {
    const state = serverRef.current;
    const view = currentView();
    if (state && view && tapBlock(state, view, extraOf(stoppedRef.current, queueRef.current.length)) === null) enqueue(pointItem(view, side, newClientKey()));
  };
  const setGame = (score1: number, score2: number) => {
    const view = currentView();
    if (view && !view.uncertain) enqueue(setItem(view, score1, score2, newClientKey()));
  };
  const undo = () => {
    const view = currentView();
    if (!view || view.uncertain || stoppedRef.current) return;
    if (heldRef.current) {
      const rest = undoHeld(queueRef.current);
      return rest ? setQueue(rest) : setNotice(HELD_UNDO_NOTICE);
    }
    if (undoMode(queueRef.current, sentKeys.current) === 'remove-last') return setQueue(queueRef.current.slice(0, -1));
    if (problem === 'network' && queueRef.current.length === 0) return setNotice(OFFLINE_UNDO_NOTICE);
    enqueue(undoItem(view, newClientKey()));
  };

  const wakeRefs = useMemo(() => ({ alive, timer, retryPending, failures, queueRef, inFlight, heldRef, stoppedRef }), []);
  useLivePointWake(wakeRefs, flush, refresh);
  useScreenWakeLock();

  const view = useMemo(() => (server ? foldView(server, queue) : null), [server, queue]);
  const block = server && view ? tapBlock(server, view, extraOf(stopped, queue.length)) : null;
  return {
    server,
    view,
    block,
    pending: queue.length,
    /** Taps waiting because the match is finished (0 when nothing is held). */
    held: held ? heldCount(queue) : 0,
    points: queue.filter((item) => item.action === 'POINT').length,
    unsentCount: () => queueRef.current.length,
    sending,
    offline: problem === 'network',
    serverError: problem === 'server',
    notice,
    dismissNotice: () => setNotice(null),
    loadError,
    reload: () => refresh(false),
    tap,
    undo,
    setGame,
    discardHeld,
  };
}
