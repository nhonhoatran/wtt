import { PUBLIC_NEW_PROFILE_NAME_MAX, PUBLIC_NEW_PROFILE_NAME_MIN } from '@kamito/shared';
import { DatePicker, Form, Input, Radio } from 'antd';
import dayjs from 'dayjs';
import { DISPLAY_DATE_FORMAT } from '../events/event-labels';
import { GENDER_OPTIONS } from '../players/player-labels';

/**
 * The four person fields BTC checks before a profile is created (new-profile claims and a typed doubles partner).
 * Rendered inside the caller's `Form`; field names are those of `NewProfileFormValues`. `last` drops the bottom margin of the final
 * field when the caller's own gap follows.
 */
export function NewProfileFormFields({ last = false }: { last?: boolean }) {
  return (
    <>
      <Form.Item name="fullName" label="Họ tên" rules={[{ required: true, whitespace: true, message: 'Nhập họ tên' }, { min: PUBLIC_NEW_PROFILE_NAME_MIN, max: PUBLIC_NEW_PROFILE_NAME_MAX, message: `Họ tên từ ${PUBLIC_NEW_PROFILE_NAME_MIN} đến ${PUBLIC_NEW_PROFILE_NAME_MAX} ký tự` }]}>
        <Input />
      </Form.Item>
      <Form.Item name="gender" label="Giới tính" rules={[{ required: true, message: 'Chọn giới tính' }]}>
        <Radio.Group optionType="button" options={GENDER_OPTIONS} />
      </Form.Item>
      <Form.Item name="birthDate" label="Ngày sinh" rules={[{ required: true, message: 'Nhập ngày sinh' }]}>
        <DatePicker format={DISPLAY_DATE_FORMAT} disabledDate={(day) => day.isAfter(dayjs(), 'day')} />
      </Form.Item>
      <Form.Item name="club" label="Câu lạc bộ" style={last ? { marginBottom: 0 } : undefined}>
        <Input />
      </Form.Item>
    </>
  );
}
