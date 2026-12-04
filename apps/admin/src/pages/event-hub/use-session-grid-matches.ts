import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { apiFetch } from '../../api/http-client';
import { adminListUrl } from '../../api/admin-list-url';
import { requestRelogin } from '../../api/relogin-request';
import { lostSessionCode } from '../results/lost-session-code';
import { RESULTS_REFRESH_MS } from '../results/results-list-order';
import { scheduleKey, type ScheduleMatch } from './schedule-types';

/**
 * All matches of one session; the grid and the status bar read the same cached query.
 * `live` (today's session; a picked match does not pause it, see reconcilePick) adds a background refresh every 15 s and on tab focus;
 * a polled 401 then stops it and asks for the password once.
 */
export function useSessionGridMatches(eventId: string, sessionId: string, live = false) {
  const query = useQuery({
    queryKey: [...scheduleKey(eventId), 'grid', sessionId],
    queryFn: async ({ signal }) => {
      const url = adminListUrl(`/admin/events/${eventId}/matches`, { filters: { sessionId } });
      return apiFetch<{ data: ScheduleMatch[]; total: number; truncated?: boolean }>(url, { signal, background: live });
    },
    refetchInterval: (state) => (live && !lostSessionCode(state.state.error) ? RESULTS_REFRESH_MS : false),
    refetchOnWindowFocus: live,
    retry: (count, error) => !lostSessionCode(error) && count < 3,
  });
  const lostCode = lostSessionCode(query.error);
  const askedAt = useRef(0);
  const { refetch, errorUpdatedAt } = query;
  useEffect(() => {
    if (!live || !lostCode || askedAt.current === errorUpdatedAt) return;
    askedAt.current = errorUpdatedAt;
    void requestRelogin(lostCode).then((signedIn) => { if (signedIn) void refetch(); });
  }, [live, lostCode, errorUpdatedAt, refetch]);
  return query;
}
