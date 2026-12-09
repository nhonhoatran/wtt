import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../api/http-client';
import { adminListUrl } from '../../api/admin-list-url';
import type { BoardPrevious } from './ranking-board-labels';
import type { SnapshotRecord } from './ranking-snapshots-page';

export type BoardSnapshot = SnapshotRecord & { createdAt: string };

export interface BoardSummary {
  rows: number;
  changed: number;
  newcomers: number;
  /** null for ELO periods (no expiring ledger points). */
  expiredPoints: number | null;
  previous: BoardPrevious | null;
}

export const currentSnapshotKey = (listId: string | null) => ['admin-ranking-board', 'current', listId];
export const summaryKey = (snapshotId: string | undefined) => ['admin-ranking-board', 'summary', snapshotId];

const latest = async (listId: string, status: 'DRAFT' | 'PUBLISHED') => {
  const url = adminListUrl('/admin/ranking-snapshots', { pageSize: 1, sort: 'asOfDate:desc', filters: { listId, status } });
  return (await apiFetch<{ data: BoardSnapshot[] }>(url)).data[0] ?? null;
};

/** The working copy of a list: its newest draft, otherwise its newest published snapshot, otherwise null. */
export function useCurrentSnapshot(listId: string | null) {
  return useQuery({
    queryKey: currentSnapshotKey(listId),
    enabled: listId !== null,
    queryFn: async () => (await latest(listId!, 'DRAFT')) ?? (await latest(listId!, 'PUBLISHED')),
  });
}

export function useBoardSummary(snapshotId: string | undefined) {
  return useQuery({
    queryKey: summaryKey(snapshotId),
    enabled: Boolean(snapshotId),
    queryFn: async () => (await apiFetch<{ data: BoardSummary }>(`/admin/ranking-snapshots/${encodeURIComponent(snapshotId!)}/summary`)).data,
  });
}
