import { Alert, Button, Form, InputNumber, Modal, Typography } from 'antd';
import { useState } from 'react';
import { MATCH_DURATION_MAX_MINUTES, MATCH_DURATION_MIN_MINUTES } from '@kamito/shared';
import { ApiError, apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { matchesKey } from '../results/match-types';
import { scheduleKey, type ScheduleMatch } from './schedule-types';

/** "Thời lượng riêng…": planning minutes for this match only (empty = the format's estimate). Later published times on the table change. */
export function MatchDurationModal({ match, onClose }: { match: ScheduleMatch; onClose: () => void }) {
  const [minutes, setMinutes] = useState<number | null>(match.estimatedMinutesOverride ?? null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const save = useApiMutation<number | null, unknown>({
    call: (value) => apiFetch(`/admin/matches/${match.id}/duration`, { method: 'PUT', body: { expectedScheduleVersion: match.scheduleVersion, minutes: value } }),
    successText: 'Đã lưu thời lượng riêng',
    invalidate: [scheduleKey(match.eventId), matchesKey(match.eventId)],
    toastErrors: false,
    onError: ({ error, text }) => setFieldError(error instanceof ApiError ? (error.errors?.minutes ?? (error.statusCode === 409 ? error.message : text)) : text),
  });
  const submit = async (value: number | null) => {
    setFieldError(null);
    if (await save.run(value)) onClose();
  };
  return (
    <Modal
      open
      title={`Thời lượng riêng của trận #${match.matchNo}`}
      onCancel={onClose}
      destroyOnHidden
      footer={[
        <Button key="reset" disabled={save.busy || match.estimatedMinutesOverride == null} onClick={() => void submit(null)}>Theo thể thức</Button>,
        <Button key="cancel" onClick={onClose}>Hủy</Button>,
        <Button key="ok" type="primary" loading={save.busy} disabled={minutes === null} onClick={() => void submit(minutes)}>Lưu</Button>,
      ]}
    >
      <Alert type="warning" showIcon message="Giờ công bố của các trận sau trên bàn sẽ đổi." style={{ marginBottom: 16 }} />
      <Form layout="vertical" onFinish={() => minutes !== null && void submit(minutes)}>
        <Form.Item label="Thời lượng (phút)" validateStatus={fieldError ? 'error' : undefined} help={fieldError ?? undefined}>
          <InputNumber autoFocus min={MATCH_DURATION_MIN_MINUTES} max={MATCH_DURATION_MAX_MINUTES} precision={0} value={minutes} onChange={setMinutes} addonAfter="phút" />
        </Form.Item>
        <Typography.Text type="secondary">Để trống rồi bấm "Theo thể thức" để dùng thời lượng ước tính của thể thức.</Typography.Text>
      </Form>
    </Modal>
  );
}
