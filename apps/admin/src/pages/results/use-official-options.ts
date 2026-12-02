import type { OfficialOption } from '@kamito/shared';
import { useCan } from '@refinedev/core';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../api/http-client';
import { ROLE_LABELS } from '../../layout/menu-groups';

export const OFFICIAL_OPTIONS_KEY = ['admin-official-options'] as const;

export interface OfficialSelectOption {
  value: string;
  /** "{name} · {role}", e.g. "Lan · Trọng tài". */
  label: string;
  role: OfficialOption['role'];
}

/** Select options of the active umpires and chief referees; empty for roles that may not list officials. */
export function useOfficialOptions() {
  const canList = useCan({ resource: 'officials', action: 'list' }).data?.can ?? false;
  const query = useQuery({
    queryKey: OFFICIAL_OPTIONS_KEY,
    queryFn: async () => (await apiFetch<{ data: OfficialOption[] }>('/admin/officials')).data,
    enabled: canList,
    staleTime: 60_000,
  });
  const options: OfficialSelectOption[] = (query.data ?? []).map((official) => ({ value: official.id, label: `${official.name} · ${ROLE_LABELS[official.role]}`, role: official.role }));
  return { options, isLoading: query.isLoading, isError: query.isError, canList };
}

/**
 * A locked account stays assigned but drops out of the lookup: keep its name in the list, marked "(đã khóa)" once the
 * lookup is known good (`known`), plain while it is still loading or failed.
 */
export function withLockedOption<T extends { value: string; label: string }>(options: readonly T[], current: { id: string; name: string } | null | undefined, known: boolean): { value: string; label: string }[] {
  if (!current || options.some((option) => option.value === current.id)) return [...options];
  return [{ value: current.id, label: known ? `${current.name} (đã khóa)` : current.name }, ...options];
}
