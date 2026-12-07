import { useCan } from '@refinedev/core';
import { Flex, InputNumber, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { TABLE_DELAY_MAX_MINUTES } from '@kamito/shared';
import { ApiError, apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { sessionsKey, type SessionRecord, type SessionTable } from './schedule-types';

const FIELD_WIDTH = 96;
const FIELD_ID_PREFIX = 'table-delay';

/** "Bàn trễ (phút)" for desk roles: the fallback for umpires who do not use the app. Saved on blur or Enter; shifts the forecast only. */
export function TableDelayField({ eventId, session, table }: { eventId: string; session: Pick<SessionRecord, 'id'>; table: SessionTable }) {
  const canAmend = useCan({ resource: 'matches', action: 'amend' }).data?.can ?? false;
  const saved = table.delayMinutes ?? 0;
  const [value, setValue] = useState<number | null>(saved);
  useEffect(() => setValue(saved), [saved]);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const { run, busy } = useApiMutation<number, unknown>({
    call: (delayMinutes) => apiFetch(`/admin/events/${eventId}/sessions/${session.id}/tables/${table.tableId}/delay`, { method: 'PUT', body: { delayMinutes } }),
    successText: 'Đã lưu giờ trễ của bàn',
    invalidate: [sessionsKey(eventId)],
    toastErrors: false,
    onError: ({ error, text }) => setFieldError(error instanceof ApiError ? (error.errors?.delayMinutes ?? text) : text),
  });
  if (!canAmend) return null;
  const save = () => {
    if (value === null || value === saved) return;
    setFieldError(null);
    void run(value);
  };
  const id = `${FIELD_ID_PREFIX}-${table.tableId}`;
  return (
    <Flex vertical gap={4}>
      <Flex align="center" gap="small">
        <label htmlFor={id}>
          <Typography.Text type="secondary">Bàn trễ (phút)</Typography.Text>
        </label>
        <InputNumber
          id={id}
          size="small"
          min={0}
          max={TABLE_DELAY_MAX_MINUTES}
          precision={0}
          value={value}
          disabled={busy}
          status={fieldError ? 'error' : undefined}
          style={{ width: FIELD_WIDTH }}
          onChange={setValue}
          onBlur={save}
          onPressEnter={save}
        />
      </Flex>
      {fieldError && <Typography.Text type="danger">{fieldError}</Typography.Text>}
    </Flex>
  );
}
