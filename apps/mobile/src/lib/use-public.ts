import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { ApiError, readPublic, type ApiErrorKind } from './api';

interface State<T> {
  path: string;
  data: T | null;
  loading: boolean;
  error: ApiErrorKind | null;
  updatedAt: number | null;
}

export function usePublic<T>(path: string | null, pollMs = 0, keepPolling?: (data: T) => boolean) {
  const [active, setActive] = useState(
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  );
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<State<T>>({
    path: '',
    data: null,
    loading: true,
    error: null,
    updatedAt: null,
  });
  useEffect(() => {
    const listener = AppState.addEventListener('change', (next) => setActive(next === 'active'));
    return () => listener.remove();
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (!path || !active) return;
      let stopped = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let controller: AbortController;
      let failures = 0;
      const load = async () => {
        controller = new AbortController();
        const deadline = setTimeout(() => controller.abort(), 10_000);
        let retryAfter = 0;
        let continuePolling = true;
        setState((old) =>
          old.path === path
            ? { ...old, loading: true }
            : { path, data: null, loading: true, error: null, updatedAt: null },
        );
        try {
          const data = await readPublic<T>(path, controller.signal);
          continuePolling = keepPolling?.(data) ?? true;
          if (!stopped) setState({ path, data, loading: false, error: null, updatedAt: Date.now() });
          failures = 0;
        } catch (error) {
          if (stopped) return;
          const failure = error instanceof ApiError ? error : new ApiError('unavailable');
          retryAfter = failure.retryAfterMs;
          failures++;
          setState((old) => ({
            ...old,
            loading: false,
            error: failure.kind,
            data: failure.kind === 'not_found' ? null : old.data,
          }));
          if (failure.kind === 'not_found') return;
        } finally {
          clearTimeout(deadline);
        }
        if (!stopped && continuePolling && pollMs > 0)
          timer = setTimeout(() => void load(), Math.max(pollMs * 2 ** Math.min(failures, 4), retryAfter));
      };
      void load();
      return () => {
        stopped = true;
        clearTimeout(timer);
        controller?.abort();
      };
    }, [path, active, revision, pollMs, keepPolling]),
  );
  const current =
    state.path === path ? state : { data: null, loading: Boolean(path), error: null, updatedAt: null };
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  return { ...current, refresh };
}
