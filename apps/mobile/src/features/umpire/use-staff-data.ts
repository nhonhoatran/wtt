import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StaffError } from './staff-api';
import { useStaffSession } from './session';

export function useStaffData<T>(path: string, pollMs = 0) {
  const { controller, mode, session } = useStaffSession();
  const [revision, setRevision] = useState(0);
  const key = `${session?.token ?? ''}:${path}`;
  const [state, setState] = useState<{ key: string; data: T | null; loading: boolean; error: string | null }>(
    { key: '', data: null, loading: true, error: null });
  useFocusEffect(useCallback(() => {
    if (mode !== 'ready') return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async (background = false) => {
      setState((old) => ({ key, data: old.key === key ? old.data : null, loading: true, error: null }));
      try {
        const data = await controller.request<T>(path, { signal: abort.signal, background });
        if (!abort.signal.aborted) setState({ key, data, loading: false, error: null });
      } catch (error) {
        if (!abort.signal.aborted) setState((old) => ({ ...old, loading: false,
          error: error instanceof StaffError ? error.code : 'NETWORK' }));
      }
      if (!abort.signal.aborted && pollMs > 0) timer = setTimeout(() => void load(true), pollMs);
    };
    void load();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [controller, key, mode, path, pollMs, revision]));
  return { ...(state.key === key ? state : { data: null, loading: true, error: null }),
    refresh: () => setRevision((value) => value + 1) };
}
