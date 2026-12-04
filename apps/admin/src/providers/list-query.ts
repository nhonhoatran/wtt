import type { CrudFilter, CrudSort, Pagination } from '@refinedev/core';
import { adminListQuery, type AdminListFilterValue } from '../api/admin-list-url.ts';

/** Refine's pagination, sorters and filters as the admin list query string (`q` is the search box, the rest are `filter[field]`). */
export function listQuery(pagination?: Pagination, sorters?: CrudSort[], filters?: CrudFilter[]): string {
  const fields: Record<string, AdminListFilterValue> = {};
  let q: string | undefined;
  for (const filter of filters ?? []) {
    if (!('field' in filter)) continue;
    const value = filter.value as AdminListFilterValue;
    if (filter.field === 'q') q = Array.isArray(value) ? value.join(',') : value == null ? undefined : String(value);
    else fields[filter.field] = value;
  }
  return adminListQuery({ page: pagination?.currentPage ?? 1, pageSize: pagination?.pageSize, sort: sorters?.[0], q, filters: fields });
}
