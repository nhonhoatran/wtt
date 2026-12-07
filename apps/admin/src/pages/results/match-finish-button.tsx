import { useCan } from '@refinedev/core';
import { Button } from 'antd';
import { MATCH_DAY_WRITE_TIMEOUT_MS, apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { scheduleKey } from '../event-hub/schedule-types';
import { matchDetailKey, matchesKey, type MatchListItem, type MatchWriteResponse } from './match-types';

/**
 * "Kết thúc trận" / "Hủy kết thúc" for a LIVE match: stamps the real end of play so the forecast can free the table before the result
 * is confirmed. No version is sent (the write never bumps it). Taps and Enter stay on the button: a results row opens its drawer on click.
 */
export function MatchFinishButton({ row }: { row: Pick<MatchListItem, 'id' | 'eventId' | 'status' | 'finishedAt' | 'canEnter'> }) {
  const canWrite = useCan({ resource: 'matches', action: 'update' }).data?.can ?? false;
  const finished = Boolean(row.finishedAt);
  const { run, busy } = useApiMutation<void, MatchWriteResponse>({
    call: () => apiFetch<MatchWriteResponse>(`/admin/matches/${row.id}/finish`, { method: finished ? 'DELETE' : 'POST', body: finished ? undefined : {}, timeoutMs: MATCH_DAY_WRITE_TIMEOUT_MS }),
    successText: finished ? 'Đã hủy kết thúc trận' : 'Đã kết thúc trận',
    invalidate: [matchesKey(row.eventId), matchDetailKey(row.id), scheduleKey(row.eventId)],
  });
  if (!canWrite || row.status !== 'LIVE' || row.canEnter === false) return null;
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
      {finished ? 'Hủy kết thúc' : 'Kết thúc trận'}
    </Button>
  );
}
