import { useCan } from '@refinedev/core';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from 'antd';
import { MATCH_DAY_WRITE_TIMEOUT_MS, apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { matchDetailKey, matchesKey, type MatchListItem, type MatchWriteResponse } from './match-types';
import { readFreshMatch } from './use-match-actions';
import { scheduleKey } from '../event-hub/schedule-types';
import { writeLanded } from './match-write-reconcile';

/** One-tap start from a results row. Taps and Enter stay on the button: the row's own click opens the drawer. */
export function MatchStartButton({ row }: { row: MatchListItem }) {
  const queryClient = useQueryClient();
  const canStart = useCan({ resource: 'matches', action: 'update' }).data?.can ?? false;
  const { run, busy } = useApiMutation<void, MatchWriteResponse>({
    call: () => apiFetch<MatchWriteResponse>(`/admin/matches/${row.id}/start`, { method: 'POST', body: { expectedVersion: row.version }, timeoutMs: MATCH_DAY_WRITE_TIMEOUT_MS }),
    successText: 'Đã bắt đầu trận',
    invalidate: [matchesKey(row.eventId), matchDetailKey(row.id), scheduleKey(row.eventId)],
    reconcile: async () => {
      const fresh = await readFreshMatch(queryClient, row.id);
      return writeLanded('start', { expectedVersion: row.version }, fresh) ? { data: fresh } : undefined;
    },
  });

  // A tie starts with its first rubber, from the drawer; the API refuses a tie-level start.
  if (!canStart || row.isTie || row.status !== 'SCHEDULED' || !row.ready || row.canEnter === false) return null;
  return (
    <Button
      size="small"
      loading={busy}
      onClick={(event) => {
        event.stopPropagation();
        void run();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      Bắt đầu
    </Button>
  );
}
