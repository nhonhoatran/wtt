import { useCan } from '@refinedev/core';
import { Button, Popconfirm } from 'antd';
import { MATCH_DAY_WRITE_TIMEOUT_MS, apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { scheduleKey } from '../event-hub/schedule-types';
import { matchDetailKey, matchesKey, type MatchListItem, type MatchWriteResponse } from './match-types';

interface MatchFinishButtonProps {
  row: Pick<MatchListItem, 'id' | 'eventId' | 'status' | 'finishedAt' | 'canEnter'>;
  /** A fresher `finishedAt` than the row's (the drawer's base copy does not move on a write that keeps the version). */
  finishedAt?: string | null;
  disabled?: boolean;
}

/**
 * "Kết thúc trận" / "Hủy kết thúc" for a LIVE match: stamps the real end of play so the forecast can free the table before the result
 * is confirmed (play is over, results pending). Finishing asks first because the public pages then show the table as free.
 * No version is sent (the write never bumps it). Taps and Enter stay on the button: a results row opens its drawer on click.
 */
export function MatchFinishButton({ row, finishedAt: freshFinishedAt, disabled }: MatchFinishButtonProps) {
  const canWrite = useCan({ resource: 'matches', action: 'update' }).data?.can ?? false;
  const finished = Boolean(freshFinishedAt !== undefined ? freshFinishedAt : row.finishedAt);
  const { run, busy } = useApiMutation<void, MatchWriteResponse>({
    call: () => apiFetch<MatchWriteResponse>(`/admin/matches/${row.id}/finish`, { method: finished ? 'DELETE' : 'POST', body: finished ? undefined : {}, timeoutMs: MATCH_DAY_WRITE_TIMEOUT_MS }),
    successText: finished ? 'Đã hủy kết thúc trận' : 'Đã kết thúc trận',
    invalidate: [matchesKey(row.eventId), matchDetailKey(row.id), scheduleKey(row.eventId)],
  });
  if (!canWrite || row.status !== 'LIVE' || row.canEnter === false) return null;
  const stop = { onClick: (event: { stopPropagation: () => void }) => event.stopPropagation(), onKeyDown: (event: { stopPropagation: () => void }) => event.stopPropagation() };
  if (finished) {
    return (
      <Button size="small" loading={busy} disabled={disabled} onClick={(event) => { event.stopPropagation(); void run(); }} onKeyDown={stop.onKeyDown}>
        Hủy kết thúc
      </Button>
    );
  }
  return (
    <Popconfirm
      title="Kết thúc trận này?"
      description="Bàn sẽ hiện là trống trên trang công khai, kể cả khi chưa chốt kết quả."
      okText="Kết thúc trận"
      cancelText="Hủy"
      disabled={busy || disabled}
      onConfirm={(event) => { event?.stopPropagation(); void run(); }}
      onPopupClick={(event) => event.stopPropagation()}
    >
      <Button size="small" loading={busy} disabled={disabled} {...stop}>
        Kết thúc trận
      </Button>
    </Popconfirm>
  );
}
