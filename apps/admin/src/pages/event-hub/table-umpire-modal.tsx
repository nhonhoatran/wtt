import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Form, Modal, Select, theme } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { ApiError, apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { OFFICIAL_OPTIONS_KEY, useOfficialOptions, withLockedOption } from '../results/use-official-options';
import { sessionRangeLabel, sessionsKey, tableLabel, type SessionRecord, type SessionTable } from './schedule-types';

interface TableUmpireModalProps {
  eventId: string;
  session: SessionRecord;
  /** The board's current copy of the table: it follows the sessions poll, so it is the latest known assignment. */
  table: SessionTable;
  onClose: () => void;
}

interface FormValues {
  userId?: string | null;
}

const RULE_TEXT = 'Áp dụng cho các trận chưa chốt của bàn này trong buổi, kể cả trận xếp vào sau. Trận đã đổi trọng tài riêng giữ nguyên.';

/** One umpire per table and session; clearing the select removes the assignment. */
export function TableUmpireModal({ eventId, session, table, onClose }: TableUmpireModalProps) {
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<FormValues>();
  const { options, isLoading, isError } = useOfficialOptions();
  const current = table.umpire;
  const assign = useApiMutation<string | null, unknown>({
    call: (userId) => apiFetch(`/admin/events/${eventId}/sessions/${session.id}/tables/${table.tableId}/umpire`, { method: 'PUT', body: { userId } }),
    successText: 'Đã phân trọng tài',
    invalidate: [sessionsKey(eventId)],
    toastErrors: false,
    onError: ({ error, text }) => {
      if (error instanceof ApiError && error.errors?.userId) form.setFields([{ name: 'userId', errors: [error.errors.userId] }]);
      message.error(error instanceof ApiError ? text : 'Không phân được trọng tài');
    },
  });
  const shown = withLockedOption(options, current, !isLoading && !isError);

  // Opening re-reads the sessions and the lookup, then takes the stored umpire as the form value: another device may have changed it.
  const fetching = useIsFetching({ queryKey: sessionsKey(eventId) }) > 0;
  const started = useRef(false);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: sessionsKey(eventId) });
    void queryClient.invalidateQueries({ queryKey: OFFICIAL_OPTIONS_KEY });
  }, [queryClient, eventId]);
  useEffect(() => {
    if (fetching) started.current = true;
    else if (started.current && !fresh) {
      setFresh(true);
      form.setFieldValue('userId', current?.id);
    }
  }, [fetching, fresh, form, current?.id]);

  const submit = async (values: FormValues) => {
    if ((values.userId ?? null) === (current?.id ?? null)) {
      onClose(); // nothing changed: a stale "Phân" must not overwrite a newer assignment
      return;
    }
    if ((await assign.run(values.userId ?? null)) !== null) onClose();
  };

  return (
    <Modal
      open
      title={`Phân trọng tài · ${tableLabel(table)} · ${sessionRangeLabel(session)}`}
      okText="Phân"
      cancelText="Hủy"
      onCancel={onClose}
      onOk={() => form.submit()}
      okButtonProps={{ disabled: !fresh || isError }}
      confirmLoading={assign.busy}
      destroyOnHidden
    >
      {isError && (
        <Alert
          type="error"
          showIcon
          message="Không tải được danh sách trọng tài"
          action={<Button size="small" onClick={() => void queryClient.invalidateQueries({ queryKey: OFFICIAL_OPTIONS_KEY })}>Thử lại</Button>}
          style={{ marginBottom: token.margin }}
        />
      )}
      <Form form={form} layout="vertical" initialValues={{ userId: current?.id }} onFinish={submit}>
        <Form.Item name="userId" label="Trọng tài" extra={RULE_TEXT}>
          <Select allowClear showSearch optionFilterProp="label" placeholder="Chưa phân trọng tài" loading={isLoading} options={shown} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
