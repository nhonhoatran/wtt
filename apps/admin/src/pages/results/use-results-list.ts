import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../api/http-client';
import { requestRelogin } from '../../api/relogin-request';
import { SEARCH_DEBOUNCE_MS, useDebouncedValue } from '../../components/use-debounced-value';
import { useListPageSize } from '../../providers/use-list-page-size';
import { subEventsKey, type SubEventRecord } from '../event-hub/sub-event-labels';
import { lostSessionCode } from './lost-session-code';
import { firstOpenMatch, matchesKey, type MatchListItem } from './match-types';
import { RESULTS_REFRESH_MS, resultsSort } from './results-list-order';
import type { PickerEvent } from './use-results-event';
import { useResultsScheduleFilter } from './use-results-schedule-filter';
import { useStoredStatusFilter } from './use-stored-status-filter';

const FALLBACK_PAGE_SIZE = 20;

export interface MatchPage {
  data: MatchListItem[];
  total: number;
  truncated?: boolean;
}

interface FetchOptions {
  signal?: AbortSignal;
  background?: boolean;
}

/** Filters, server-side paging and the match query behind the results list. */
export function useResultsList(event: PickerEvent) {
  const eventId = event.id;
  const ongoing = event.lifecycle === 'ONGOING';
  const pageSize = useListPageSize() ?? FALLBACK_PAGE_SIZE;
  const [status, setStatus] = useStoredStatusFilter();
  const [subEventId, setSubEventId] = useState<string | undefined>();
  const [umpireId, setUmpireId] = useState<string | undefined>();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);
  const schedule = useResultsScheduleFilter(eventId, ongoing);
  const { sessionId, tableId } = schedule;
  // The API returns a session whole and unpaged.
  const wholeList = Boolean(sessionId);
  // Page changes inside a whole list are client-side, so they never refetch.
  const apiPage = wholeList ? 1 : page;
  const sort = resultsSort(sessionId, tableId);

  const subEvents = useQuery({
    queryKey: subEventsKey(eventId),
    queryFn: async () => (await apiFetch<{ data: SubEventRecord[] }>(`/admin/events/${eventId}/sub-events`)).data,
  });

  const fetchPage = async (target: number, options: FetchOptions = {}): Promise<MatchPage> => {
    const params = new URLSearchParams({ page: String(target), pageSize: String(pageSize), sort, 'filter[status]': status, include: 'none' });
    if (q) params.set('q', q);
    if (subEventId) params.set('filter[subEventId]', subEventId);
    if (sessionId) params.set('filter[sessionId]', sessionId);
    if (tableId) params.set('filter[tableId]', tableId);
    if (umpireId) params.set('filter[umpireId]', umpireId);
    return apiFetch<MatchPage>(`/admin/events/${eventId}/matches?${params}`, options);
  };

  // Polling stops on a lost session; such a 401 is never retried (the re-login modal is the way forward).
  const refreshing = {
    refetchInterval: (query: { state: { error: unknown } }) => (ongoing && !lostSessionCode(query.state.error) ? RESULTS_REFRESH_MS : false),
    refetchOnWindowFocus: ongoing,
    retry: (count: number, error: unknown) => !lostSessionCode(error) && count < 3,
  };
  const filters = [q, status, subEventId, sessionId, tableId, umpireId];
  const matches = useQuery({
    queryKey: [...matchesKey(eventId), apiPage, pageSize, ...filters],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => fetchPage(apiPage, { signal, background: true }),
    ...refreshing,
  });

  // A paged list cannot see its first playable match from one page, so it asks for it; a whole list reads it from its rows.
  const nextOpen = useQuery({
    queryKey: [...matchesKey(eventId), 'next-open', ...filters],
    enabled: !wholeList && status !== 'OFFICIAL',
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => firstOpenMatch((await fetchPage(1, { signal, background: true })).data)?.id ?? null,
    ...refreshing,
  });
  const rows = matches.data?.data;
  const nextId = wholeList ? firstOpenMatch(rows)?.id : (nextOpen.data ?? undefined);

  // Ask for the password once per failed answer; once signed in again the refetch clears the error and polling resumes.
  const lostCode = lostSessionCode(matches.error);
  const askedAt = useRef(0);
  const { refetch, errorUpdatedAt } = matches;
  useEffect(() => {
    if (!lostCode || askedAt.current === errorUpdatedAt) return;
    askedAt.current = errorUpdatedAt;
    void requestRelogin(lostCode).then((signedIn) => { if (signedIn) void refetch(); });
  }, [lostCode, errorUpdatedAt, refetch]);

  const resetPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };
  return {
    eventId,
    pageSize,
    page,
    setPage,
    status,
    search,
    subEventId,
    umpireId,
    schedule,
    subEvents: subEvents.data ?? [],
    matches,
    rows,
    nextId,
    wholeList,
    timeZone: event.timezone,
    fetchPage,
    /** Time of the last successful fetch of the shown list; 0 while nothing has loaded. */
    updatedAt: matches.isPlaceholderData ? 0 : matches.dataUpdatedAt,
    onStatus: resetPage(setStatus),
    onSubEvent: resetPage(setSubEventId),
    onUmpire: resetPage(setUmpireId),
    onSearch: resetPage(setSearch),
    onSession: resetPage(schedule.setSession),
    onTable: resetPage(schedule.setTable),
  };
}

export type ResultsList = ReturnType<typeof useResultsList>;
