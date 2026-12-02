import { useCan } from '@refinedev/core';
import { Select } from 'antd';
import { apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { matchDetailKey, matchesKey, type MatchDetail, type MatchWriteResponse } from './match-types';
import { useOfficialOptions, withLockedOption } from './use-official-options';

const FIELD_MAX_WIDTH = 320;

/** The match's own umpire for those who assign; empty means "the table's umpire". Hidden once the result is official. */
export function MatchUmpireField({ detail }: { detail: MatchDetail }) {
  const canAssign = useCan({ resource: 'officials', action: 'update' }).data?.can ?? false;
  const { options, isLoading, isError } = useOfficialOptions();
  const { run, busy } = useApiMutation<string | null, MatchWriteResponse>({
    call: (userId) => apiFetch<MatchWriteResponse>(`/admin/matches/${detail.id}/umpire`, { method: 'PUT', body: { userId } }),
    successText: (_data, userId) => (userId ? 'Đã phân trọng tài' : 'Đã trả về trọng tài của bàn'),
    invalidate: [matchDetailKey(detail.id), matchesKey(detail.eventId)],
  });

  if (!canAssign || detail.status === 'OFFICIAL') return null;
  const chosen = detail.umpire?.source === 'MATCH' ? detail.umpire : null;
  const shown = withLockedOption(options, chosen, !isLoading && !isError);
  const tableUmpire = detail.umpire?.source === 'TABLE' ? detail.umpire : null;

  return (
    <Select
      aria-label="Trọng tài"
      allowClear
      showSearch
      optionFilterProp="label"
      placeholder={tableUmpire ? `Theo bàn: ${tableUmpire.name}` : 'Chưa phân trọng tài'}
      // null (not undefined) keeps the field controlled, so a cleared match shows its placeholder again.
      value={chosen?.id ?? null}
      options={shown}
      loading={isLoading || busy}
      disabled={busy}
      onChange={(userId: string | null | undefined) => void run(userId ?? null)}
      style={{ width: '100%', maxWidth: FIELD_MAX_WIDTH }}
    />
  );
}
