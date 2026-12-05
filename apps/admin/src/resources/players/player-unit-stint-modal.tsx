import { App, DatePicker, Form, Input, Modal } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import type { PlayerUnitStintView } from '@kamito/shared';
import { ApiError, apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { UnitSelect } from '../../components/unit-select';
import { DATE_ONLY_FORMAT, DISPLAY_DATE_FORMAT } from '../events/event-labels';

interface StintValues {
  unitId: string;
  fromDate: Dayjs;
  toDate?: Dayjs | null;
  note?: string;
}

interface PlayerUnitStintModalProps {
  playerId: string;
  open: boolean;
  /** Set to correct this stint; empty for "Chuyển đơn vị" (a new stint starting on a date). */
  stint?: PlayerUnitStintView | null;
  onClose: () => void;
  onSaved: () => unknown;
}

const NOTE_MAX = 200;
const FIELDS = ['unitId', 'fromDate', 'toDate', 'note'] as const;
const MESSAGES = {
  UNIT_STINT_OVERLAP: 'Khoảng ngày trùng với giai đoạn đơn vị khác của VĐV',
  UNIT_INACTIVE: 'Đơn vị này đã ngừng sử dụng',
  UNIT_NOT_FOUND: 'Không tìm thấy đơn vị',
};

const initialOf = (stint?: PlayerUnitStintView | null): Partial<StintValues> =>
  stint
    ? { unitId: stint.unit.id, fromDate: dayjs(stint.fromDate), toDate: stint.toDate ? dayjs(stint.toDate) : null, note: stint.note ?? '' }
    : { fromDate: dayjs() };

/** "Chuyển đơn vị" (new stint; the API closes the current one the day before) or the correction of one stint. */
export function PlayerUnitStintModal({ playerId, open, stint, onClose, onSaved }: PlayerUnitStintModalProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm<StintValues>();
  const editing = Boolean(stint);
  const save = useApiMutation<StintValues, unknown>({
    call: (values) => {
      const note = values.note?.trim() ?? '';
      const base = { unitId: values.unitId, fromDate: values.fromDate.format(DATE_ONLY_FORMAT) };
      if (!stint) return apiFetch(`/admin/players/${playerId}/units`, { method: 'POST', body: { ...base, ...(note && { note }) } });
      const toDate = values.toDate ? values.toDate.format(DATE_ONLY_FORMAT) : null;
      return apiFetch(`/admin/players/${playerId}/units/${stint.id}`, { method: 'PATCH', body: { ...base, toDate, note } });
    },
    successText: editing ? 'Đã sửa dòng lịch sử đơn vị' : 'Đã chuyển đơn vị',
    toastErrors: false,
    messages: MESSAGES,
    onSuccess: async () => {
      await onSaved();
      onClose();
    },
    onError: ({ error, text }) => {
      // A 422 names the fields it refused; anything else (offline, 5xx, 403) is a toast, not a field error.
      const named = error instanceof ApiError ? Object.entries(error.errors ?? {}).filter(([name]) => (FIELDS as readonly string[]).includes(name)) : [];
      if (named.length) form.setFields(named.map(([name, errorText]) => ({ name: name as keyof StintValues, errors: [errorText] })));
      else void message.error(text);
    },
  });

  return (
    <Modal
      open={open}
      title={editing ? 'Sửa dòng lịch sử đơn vị' : 'Chuyển đơn vị'}
      okText={editing ? 'Lưu' : 'Chuyển đơn vị'}
      cancelText="Hủy"
      okButtonProps={{ loading: save.busy }}
      onOk={() => form.submit()}
      onCancel={onClose}
      afterClose={() => {
        form.resetFields();
        save.clearProblem();
      }}
      destroyOnHidden
    >
      <Form<StintValues> form={form} layout="vertical" initialValues={initialOf(stint)} onFinish={(values) => void save.run(values)}>
        <Form.Item name="unitId" label="Đơn vị" rules={[{ required: true, message: 'Chọn đơn vị' }]}>
          <UnitSelect autoFocus aria-label="Đơn vị" />
        </Form.Item>
        <Form.Item
          name="fromDate"
          label="Từ ngày"
          rules={[{ required: true, message: 'Chọn ngày bắt đầu' }]}
          extra={editing ? undefined : 'Đơn vị hiện tại của VĐV kết thúc vào ngày trước đó.'}
        >
          <DatePicker format={DISPLAY_DATE_FORMAT} allowClear={false} />
        </Form.Item>
        {editing && (
          <Form.Item name="toDate" label="Đến ngày" extra="Để trống nếu đây là đơn vị hiện tại.">
            <DatePicker format={DISPLAY_DATE_FORMAT} />
          </Form.Item>
        )}
        <Form.Item name="note" label="Ghi chú" extra="Chỉ quản trị viên thấy, không hiện ở trang công khai.">
          <Input maxLength={NOTE_MAX} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
