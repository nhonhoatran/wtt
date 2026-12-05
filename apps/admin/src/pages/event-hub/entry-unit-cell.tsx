import { App, Flex, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { ApiError, apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { UnitSelect, unitLabel } from '../../components/unit-select';
import type { EntryRecord, EntryWriteResult } from './entry-labels';

const UNIT_SELECT_WIDTH = 200;

interface EntryUnitCellProps {
  entry: EntryRecord;
  /** Refreshes the table after a save (the status actions use the same reload). */
  onSaved: () => unknown;
}

/** The unit snapshot of one entry; saved as soon as another unit is picked or the choice is cleared. */
export function EntryUnitCell({ entry, onSaved }: EntryUnitCellProps) {
  const { message } = App.useApp();
  const [value, setValue] = useState<string | null>(entry.unit?.id ?? null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setValue(entry.unit?.id ?? null), [entry.unit?.id]);

  const patch = useApiMutation<string | null, EntryWriteResult<EntryRecord>>({
    call: (unitId) => apiFetch<EntryWriteResult<EntryRecord>>(`/admin/entries/${entry.id}`, { method: 'PATCH', body: { unitId } }),
    toastErrors: false,
    messages: { UNIT_INACTIVE: 'Đơn vị này đã ngừng sử dụng', UNIT_NOT_FOUND: 'Không tìm thấy đơn vị' },
    onSuccess: onSaved,
    onError: ({ error, code, text }) => {
      // Only a refusal about the unit itself stays under the control; anything else is a toast.
      if (code === 'UNIT_INACTIVE' || code === 'UNIT_NOT_FOUND') setError(text);
      else void message.error(error instanceof ApiError ? text : 'Không lưu được đơn vị');
      setValue(entry.unit?.id ?? null);
    },
  });

  const change = (unitId: string | null) => {
    setValue(unitId);
    setError(null);
    void patch.run(unitId);
  };

  return (
    <Flex vertical>
      <UnitSelect
        size="small"
        value={value}
        onChange={change}
        placeholder="—"
        disabled={patch.busy}
        status={error ? 'error' : undefined}
        aria-invalid={Boolean(error)}
        aria-label={`Đơn vị của ${entry.competitor.displayName}`}
        style={{ width: UNIT_SELECT_WIDTH }}
      />
      {error && (
        <Typography.Text type="danger" role="alert">
          {error}
        </Typography.Text>
      )}
    </Flex>
  );
}

export const entryUnitText = (entry: EntryRecord) => (entry.unit ? unitLabel(entry.unit) : '—');
