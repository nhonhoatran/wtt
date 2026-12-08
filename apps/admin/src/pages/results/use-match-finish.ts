import { MATCH_DAY_WRITE_TIMEOUT_MS, apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { scheduleKey } from '../event-hub/schedule-types';
import { matchDetailKey, matchesKey, type MatchWriteResponse } from './match-types';

/** "Kết thúc trận" (POST) or "Hủy kết thúc" (DELETE) for one match. No version is sent: the write never bumps it. */
export function useMatchFinish(row: { id: string; eventId: string }, finished: boolean) {
  return useApiMutation<void, MatchWriteResponse>({
    call: () => apiFetch<MatchWriteResponse>(`/admin/matches/${row.id}/finish`, { method: finished ? 'DELETE' : 'POST', body: finished ? undefined : {}, timeoutMs: MATCH_DAY_WRITE_TIMEOUT_MS }),
    successText: finished ? 'Đã hủy kết thúc trận' : 'Đã kết thúc trận',
    invalidate: [matchesKey(row.eventId), matchDetailKey(row.id), scheduleKey(row.eventId)],
  });
}
