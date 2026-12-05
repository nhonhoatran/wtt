import { DatePicker, Form, Input, Modal } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { UnitSelect } from '../../components/unit-select';
import { DATE_ONLY_FORMAT, DISPLAY_DATE_FORMAT } from '../events/event-labels';

interface StintValues {
  unitId: string;
  fromDate: Dayjs;
  note?: string;
}

interface PlayerUnitStintModalProps {
  playerId: string;
  open: boolean;
  onClose: () => void;
  onSaved: () => unknown;
}

const NOTE_MAX = 200;
const MESSAGES = {
  UNIT_STINT_OVERLAP: 'Ngày bắt đầu trùng hoặc nằm trước các giai đoạn đơn vị đã có của VĐV',
  UNIT_INACTIVE: 'Đơn vị này đã ngừng sử dụng',
  UNIT_NOT_FOUND: 'Không tìm thấy đơn vị',
};

/** "Chuyển đơn vị": the new unit from a date; the API closes the current stint the day before. */
export function PlayerUnitStintModal({ playerId, open, onClose, onSaved }: PlayerUnitStintModalProps) {
  const [form] = Form.useForm<StintValues>();
  const save = useApiMutation<StintValues, unknown>({
    call: (values) =>
      apiFetch(`/admin/players/${playerId}/units`, {
        method: 'POST',
        body: {
          unitId: values.unitId,
          fromDate: values.fromDate.format(DATE_ONLY_FORMAT),
          ...(values.note?.trim() && { note: values.note.trim() }),
        },
      }),
    successText: 'Đã chuyển đơn vị',
    toastErrors: false,
    messages: MESSAGES,
    onSuccess: async () => {
      await onSaved();
      onClose();
    },
    onError: ({ code, text }) => form.setFields([{ name: code === 'UNIT_STINT_OVERLAP' ? 'fromDate' : 'unitId', errors: [text] }]),
  });

  return (
    <Modal
      open={open}
      title="Chuyển đơn vị"
      okText="Chuyển đơn vị"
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
      <Form<StintValues> form={form} layout="vertical" initialValues={{ fromDate: dayjs() }} onFinish={(values) => void save.run(values)}>
        <Form.Item name="unitId" label="Đơn vị" rules={[{ required: true, message: 'Chọn đơn vị' }]}>
          <UnitSelect autoFocus aria-label="Đơn vị" />
        </Form.Item>
        <Form.Item name="fromDate" label="Từ ngày" rules={[{ required: true, message: 'Chọn ngày bắt đầu' }]} extra="Đơn vị hiện tại của VĐV kết thúc vào ngày trước đó.">
          <DatePicker format={DISPLAY_DATE_FORMAT} allowClear={false} />
        </Form.Item>
        <Form.Item name="note" label="Ghi chú" extra="Chỉ quản trị viên thấy, không hiện ở trang công khai.">
          <Input maxLength={NOTE_MAX} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
