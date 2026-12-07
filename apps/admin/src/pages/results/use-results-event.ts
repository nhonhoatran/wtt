import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { apiFetch } from '../../api/http-client';
import { adminListUrl } from '../../api/admin-list-url';
import { readStoredChoice, writeStoredChoice } from '../../components/stored-choice';
import { SEARCH_DEBOUNCE_MS, useDebouncedValue } from '../../components/use-debounced-value';
import { useListPageSize } from '../../providers/use-list-page-size';
import type { EventRecord } from '../../resources/events/event-labels';

const STORAGE_KEY = 'kamito.admin.results.eventId';
const FALLBACK_PAGE_SIZE = 20;

export type PickerEvent = Pick<EventRecord, 'id' | 'name' | 'lifecycle' | 'timezone' | 'liveScoringMode'>;

const listUrl = (params: { pageSize?: string; q?: string; lifecycle?: string }) =>
  adminListUrl('/admin/events', { page: 1, pageSize: Number(params.pageSize) || undefined, sort: 'startDate:desc', q: params.q, filters: { lifecycle: params.lifecycle } });

/**
 * Event picker state with server-side search: typing sends `q` to the API, the remembered event is loaded by id,
 * and without a valid remembered event the picker defaults to an ongoing event, else the most recent one.
 */
export function useResultsEvent() {
  const pageSize = String(useListPageSize() ?? FALLBACK_PAGE_SIZE);
  const [params] = useSearchParams();
  // A deep link (`?event=`) beats the remembered choice.
  const [chosen, setChosen] = useState<string | null>(() => params.get('event') ?? readStoredChoice(STORAGE_KEY) ?? null);
  const [text, setText] = useState('');
  const q = useDebouncedValue(text.trim(), SEARCH_DEBOUNCE_MS);

  const found = useQuery({
    queryKey: ['admin-events-picker', 'search', pageSize, q],
    queryFn: async () => (await apiFetch<{ data: PickerEvent[] }>(listUrl({ pageSize, ...(q && { q }) }))).data,
    placeholderData: keepPreviousData,
  });
  const chosenEvent = useQuery({
    queryKey: ['admin-events-picker', 'one', chosen],
    enabled: Boolean(chosen),
    retry: false,
    initialData: () => found.data?.find((event) => event.id === chosen),
    queryFn: async () => (await apiFetch<{ data: PickerEvent }>(`/admin/events/${encodeURIComponent(chosen ?? '')}`)).data,
  });
  const needsDefault = !chosen || chosenEvent.isError;
  const fallback = useQuery({
    queryKey: ['admin-events-picker', 'default'],
    enabled: needsDefault,
    queryFn: async () => {
      const ongoing = (await apiFetch<{ data: PickerEvent[] }>(listUrl({ pageSize: '1', lifecycle: 'ONGOING' }))).data[0];
      return ongoing ?? (await apiFetch<{ data: PickerEvent[] }>(listUrl({ pageSize: '1' }))).data[0] ?? null;
    },
  });

  const selected = (needsDefault ? fallback.data : chosenEvent.data) ?? undefined;
  const list = found.data ?? [];
  const options = selected && !list.some((event) => event.id === selected.id) ? [selected, ...list] : list;
  const query = needsDefault ? fallback : chosenEvent;

  const select = (id: string) => {
    setChosen(id);
    writeStoredChoice(STORAGE_KEY, id);
  };
  return {
    options,
    selected,
    select,
    onSearch: setText,
    searching: found.isFetching,
    isLoading: query.isLoading || (!selected && found.isLoading),
    isError: (needsDefault && fallback.isError) || (found.isError && !selected),
    refetch: () => Promise.all([found.refetch(), needsDefault ? fallback.refetch() : chosenEvent.refetch()]),
  };
}
