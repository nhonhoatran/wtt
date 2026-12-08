import { UNIT_AGGREGATION_LABELS, UNIT_AGGREGATIONS, UNIT_PAIR_COUNTING_LABELS, UNIT_PAIR_COUNTINGS, UNIT_TOP_N_MAX, UNIT_TOP_N_MIN, UNIT_TOP_N_SUGGESTED } from '@kamito/shared';
import { Form, InputNumber, Radio, Select, Switch } from 'antd';
import { UNIT_KIND_OPTIONS } from '../units/unit-form';

const AGGREGATION_OPTIONS = UNIT_AGGREGATIONS.map((value) => ({ value, label: UNIT_AGGREGATION_LABELS[value] }));
const PAIR_OPTIONS = UNIT_PAIR_COUNTINGS.map((value) => ({ value, label: UNIT_PAIR_COUNTING_LABELS[value] }));

/** Switch and rule of the per-list unit ranking table; the rule fields exist only while the switch is on. */
export function RankingListUnitTableFields({ editing }: { editing: boolean }) {
  const enabled = Form.useWatch('unitTableEnabled') as boolean | undefined;
  const aggregation = Form.useWatch('unitAggregation') as string | undefined;
  const kind = Form.useWatch('unitTableKind') as string | null | undefined;
  const form = Form.useFormInstance();
  // Picking "Top N" suggests N = 5 when the field is empty; the user can change it (nothing is stored as a default).
  const onAggregationChange = (value: string) => {
    if (value === 'TOP_N' && !form.getFieldValue('unitTopN')) form.setFieldValue('unitTopN', UNIT_TOP_N_SUGGESTED);
  };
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
            <Radio.Group options={AGGREGATION_OPTIONS} onChange={(event) => onAggregationChange(event.target.value as string)} />
          </Form.Item>
          {aggregation === 'TOP_N' && (
            <Form.Item name="unitTopN" label="Số VĐV được tính" rules={[{ required: true, message: 'Nhập số VĐV được tính' }]}>
              <InputNumber min={UNIT_TOP_N_MIN} max={UNIT_TOP_N_MAX} precision={0} suffix="VĐV" />
            </Form.Item>
          )}
          <Form.Item name="unitTableKind" label="Loại đơn vị" getValueFromEvent={(value: string | undefined) => value ?? null}>
            <Select options={UNIT_KIND_OPTIONS} allowClear placeholder="Mọi loại" onChange={(value?: string) => { if (!value) form.setFieldValue('unitKindFallback', false); }} />
          </Form.Item>
          <Form.Item name="unitPairCounting" label="Đôi cùng đơn vị" extra="Chỉ tính một lần: lấy điểm cao hơn của hai VĐV (bằng nhau thì VĐV xếp trước theo tên); VĐV còn lại hiện là “Không tính”.">
            <Radio.Group options={PAIR_OPTIONS} />
          </Form.Item>
          {kind && (
            <Form.Item name="unitKindFallback" label="Điểm của đơn vị khác loại" valuePropName="checked" extra="Bật: nếu đơn vị đăng ký của nội dung khác loại, tính cho đơn vị đúng loại mà VĐV thuộc tại ngày đạt điểm (theo lịch sử đơn vị).">
              <Switch />
            </Form.Item>
          )}
          <Form.Item name="unitIncludeHidden" label="Xếp hạng đơn vị đang ẩn" valuePropName="checked" extra="Tắt: đơn vị đang ẩn không có trong bản nháp dựng sau.">
            <Switch />
          </Form.Item>
        </>
      )}
    </>
  );
}
