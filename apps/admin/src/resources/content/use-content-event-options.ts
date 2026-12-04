import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { apiFetch } from '../../api/http-client';
import { adminListUrl } from '../../api/admin-list-url';
import { SEARCH_DEBOUNCE_MS, useDebouncedValue } from '../../components/use-debounced-value';
import { useListPageSize } from '../../providers/use-list-page-size';

interface EventOption { id: string; name: string }

export function useContentEventOptions(selected: string[] = []) {
  const pageSize = useListPageSize();
  const [text, setText] = useState('');
  const q = useDebouncedValue(text.trim(), SEARCH_DEBOUNCE_MS);
  const query = useQuery({
    queryKey: ['content-events', pageSize, q],
    queryFn: async () => {
      return (await apiFetch<{ data: EventOption[] }>(adminListUrl('/admin/events', { pageSize, sort: 'startDate:desc', q }))).data;
    },
    placeholderData: keepPreviousData,
  });
  const matches = query.data ?? [];
  const ids = new Set(matches.map(({ id }) => id));
  const missing = useQueries({
    queries: selected.filter((id) => !ids.has(id)).map((id) => ({
      queryKey: ['content-events', id],
      retry: false,
      queryFn: async () => (await apiFetch<{ data: EventOption }>(`/admin/events/${encodeURIComponent(id)}`)).data,
    })),
  });
  const options = [...matches, ...missing.flatMap(({ data }) => data ? [data] : [])].map(({ id, name }) => ({ value: id, label: name }));
  return { options, showSearch: true as const, filterOption: false as const, loading: query.isFetching, onSearch: setText };
}
