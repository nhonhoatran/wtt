import { Form, Radio, Switch } from 'antd';
import { GROUP_SEEDING_OPTIONS } from './draw-labels';

/** GROUP draws only: how seeds are placed into groups and whether units are kept apart. */
export function DrawGroupRulesFields() {
  return (
    <>
      <Form.Item
        name="groupSeedingMode"
        label="Cách xếp hạt giống vào bảng"
        extra="Hạt giống cùng bậc (3–4, 5–8…) được bốc ngẫu nhiên vào các bảng của nhóm đó."
      >
        <Radio.Group options={GROUP_SEEDING_OPTIONS} />
      </Form.Item>
      <Form.Item
        name="separateByUnit"
        label="Tách VĐV cùng đơn vị"
        valuePropName="checked"
        extra="VĐV/cặp cùng đơn vị (Đoàn/CLB) được chia vào các bảng khác nhau khi có thể."
      >
        <Switch />
      </Form.Item>
    </>
  );
}
