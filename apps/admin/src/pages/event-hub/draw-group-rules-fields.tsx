import { Form, Radio, Switch } from 'antd';
import type { GroupSeedingMode } from './draw-types';

const SEEDING_OPTIONS: { value: GroupSeedingMode; label: string }[] = [
  { value: 'POT_ORDER', label: 'Theo nhóm hạt giống (hiện tại)' },
  { value: 'SNAKE', label: 'Rắn (ITTF): 1→A, 2→B… rồi quay lại' },
];

/** GROUP draws only: how seeds are placed into groups and whether units are kept apart. */
export function DrawGroupRulesFields() {
  return (
    <>
      <Form.Item
        name="groupSeedingMode"
        label="Cách xếp hạt giống vào bảng"
        extra="Hạt giống cùng nhóm (3–4, 5–8…) được bốc ngẫu nhiên vào các bảng của nhóm đó."
      >
        <Radio.Group options={SEEDING_OPTIONS} />
      </Form.Item>
      <Form.Item
        name="separateByUnit"
        label="Tách VĐV cùng đơn vị"
        valuePropName="checked"
        extra="VĐV/cặp cùng đơn vị (Đoàn) được chia vào các bảng khác nhau khi có thể."
      >
        <Switch />
      </Form.Item>
    </>
  );
}
