import { UNIT_AGGREGATION_LABELS, UNIT_AGGREGATIONS, UNIT_TOP_N_MAX, UNIT_TOP_N_MIN } from '@kamito/shared';
import { Form, InputNumber, Radio, Select, Switch } from 'antd';
import { UNIT_KIND_OPTIONS } from '../units/unit-form';

const AGGREGATION_OPTIONS = UNIT_AGGREGATIONS.map((value) => ({ value, label: UNIT_AGGREGATION_LABELS[value] }));

/** Switch and rule of the per-list unit ranking table; the rule fields exist only while the switch is on. */
export function RankingListUnitTableFields({ editing }: { editing: boolean }) {
  const enabled = Form.useWatch('unitTableEnabled') as boolean | undefined;
  const aggregation = Form.useWatch('unitAggregation') as string | undefined;
  return (
    <>
      <Form.Item
        name="unitTableEnabled"
        label="Bảng xếp hạng đơn vị"
        valuePropName="checked"
        extra={
          editing
            ? 'Bật để dựng thêm bảng xếp hạng theo đơn vị (Đoàn, Ngành, CLB) cùng mỗi kỳ chốt. Áp dụng từ bản nháp dựng sau. Kỳ đã công bố giữ nguyên.'
            : 'Bật để dựng thêm bảng xếp hạng theo đơn vị (Đoàn, Ngành, CLB) cùng mỗi kỳ chốt.'
        }
      >
        <Switch />
      </Form.Item>
      {enabled && (
        <>
          <Form.Item name="unitAggregation" label="Cách cộng điểm đơn vị">
            <Radio.Group options={AGGREGATION_OPTIONS} />
          </Form.Item>
          {aggregation === 'TOP_N' && (
            <Form.Item name="unitTopN" label="Số VĐV được tính" rules={[{ required: true, message: 'Nhập số VĐV được tính' }]}>
              <InputNumber min={UNIT_TOP_N_MIN} max={UNIT_TOP_N_MAX} precision={0} suffix="VĐV" />
            </Form.Item>
          )}
          <Form.Item name="unitTableKind" label="Loại đơn vị" getValueFromEvent={(value: string | undefined) => value ?? null}>
            <Select options={UNIT_KIND_OPTIONS} allowClear placeholder="Mọi loại" />
          </Form.Item>
        </>
      )}
    </>
  );
}
