import type { BaseRecord, DataProvider } from '@refinedev/core';
import { apiFetch } from '../api/http-client';
import { listQuery } from './list-query';

// Refine resource names map 1:1 onto /api/v1/admin/<resource>.
const resourcePath = (resource: string) => `/admin/${resource}`;

export const dataProvider: DataProvider = {
  getApiUrl: () => '/api/v1/admin',
  getList: async <T extends BaseRecord>({ resource, pagination, sorters, filters }: Parameters<DataProvider['getList']>[0]) => {
    const { data, total } = await apiFetch<{ data: T[]; total: number }>(
      `${resourcePath(resource)}?${listQuery(pagination, sorters, filters)}`,
    );
    return { data, total };
  },
  getOne: async ({ resource, id }) => apiFetch(`${resourcePath(resource)}/${encodeURIComponent(String(id))}`),
  create: async ({ resource, variables }) => apiFetch(resourcePath(resource), { method: 'POST', body: variables }),
  update: async ({ resource, id, variables }) =>
    apiFetch(`${resourcePath(resource)}/${encodeURIComponent(String(id))}`, { method: 'PATCH', body: variables }),
  deleteOne: async ({ resource, id }) =>
    apiFetch(`${resourcePath(resource)}/${encodeURIComponent(String(id))}`, { method: 'DELETE' }),
};
