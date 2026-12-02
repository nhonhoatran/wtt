import type { OfficialOption } from '@kamito/shared';
import { useCan } from '@refinedev/core';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../api/http-client';

export const OFFICIAL_OPTIONS_KEY = ['admin-official-options'] as const;

/** Select options of the active umpires and chief referees; empty for roles that may not list officials. */
export function useOfficialOptions() {
  const canList = useCan({ resource: 'officials', action: 'list' }).data?.can ?? false;
  const query = useQuery({
    queryKey: OFFICIAL_OPTIONS_KEY,
    queryFn: async () => (await apiFetch<{ data: OfficialOption[] }>('/admin/officials')).data,
    enabled: canList,
    staleTime: 60_000,
  });
  const options = (query.data ?? []).map((official) => ({ value: official.id, label: official.name }));
  return { options, isLoading: query.isLoading, isError: query.isError, canList };
}
