/** A filter value as callers hold it: arrays join with commas; empty, null and undefined are left out. */
export type AdminListFilterValue = string | number | boolean | readonly string[] | null | undefined;

export interface AdminListParams {
  page?: number;
  pageSize?: number;
  /** `field:order`, e.g. `matchNo:asc`. */
  sort?: string | { field: string; order: string };
  /** Free-text search, sent as `q`. */
  q?: string;
  /** Sent as `filter[key]=value`, in the order given. */
  filters?: Readonly<Record<string, AdminListFilterValue>>;
  /** Other query parameters (e.g. `include`), sent as they are. */
  extra?: Readonly<Record<string, string>>;
}

const isBlank = (value: AdminListFilterValue): value is null | undefined | '' | readonly never[] =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);

/**
 * The one encoder of the admin list contract: `page`, `pageSize`, `sort`, `filter[key]`, `q`.
 * Parameter order is fixed (page, pageSize, sort, filters, q, extra) so URLs are stable; URLSearchParams does the escaping.
 */
export function adminListQuery({ page, pageSize, sort, q, filters, extra }: AdminListParams): string {
  const params = new URLSearchParams();
  if (page !== undefined) params.set('page', String(page));
  if (pageSize) params.set('pageSize', String(pageSize));
  if (sort) params.set('sort', typeof sort === 'string' ? sort : `${sort.field}:${sort.order}`);
  for (const [key, value] of Object.entries(filters ?? {})) {
    if (isBlank(value)) continue;
    params.set(`filter[${key}]`, Array.isArray(value) ? value.join(',') : String(value));
  }
  if (q) params.set('q', q);
  for (const [key, value] of Object.entries(extra ?? {})) params.set(key, value);
  return params.toString();
}

/** `path` is the API path under /api/v1, e.g. `/admin/events/<id>/matches`. */
export const adminListUrl = (path: string, params: AdminListParams): string => `${path}?${adminListQuery(params)}`;
