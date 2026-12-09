import { ELO_INITIAL_MAX, ELO_INITIAL_MIN, ELO_K_MAX, ELO_K_MIN, RANKING_METHOD_LABELS, RANKING_METHODS, type RankingMethod } from '@kamito/shared';
import { Form, InputNumber, Radio } from 'antd';
import type { ReactNode } from 'react';

/** ELO is singles only: the option is disabled while the list is a doubles list. */
export function RankingListMethodFields({ editing, children }: { editing: boolean; children: ReactNode }) {
  const method = Form.useWatch('method') as RankingMethod | undefined;
  const kind = Form.useWatch('competitorKind') as string | undefined;
  const form = Form.useFormInstance();
  const options = RANKING_METHODS.map((value) => ({ value, label: RANKING_METHOD_LABELS[value], disabled: value === 'ELO' && kind === 'DOUBLES' }));
  const extra = `ELO tính điểm từ kết quả từng trận đơn.${editing ? ' Áp dụng từ bản nháp dựng sau. Kỳ đã công bố giữ nguyên.' : ''}${kind === 'DOUBLES' ? ' Chỉ dùng cho bảng đơn.' : ''}`;
  // The unit table has no ELO variant, so switching to ELO also turns it off.
  const onChange = (value: RankingMethod) => {
    if (value === 'ELO') form.setFieldValue('unitTableEnabled', false);
  };
  return (
    <>
      <Form.Item name="method" label="Cách xếp hạng" extra={extra}>
        <Radio.Group options={options} onChange={(event) => onChange(event.target.value as RankingMethod)} />
      </Form.Item>
      {method === 'ELO' ? (
        <>
          <Form.Item name="eloK" label="Hệ số K" extra="Mức thay đổi tối đa sau một trận. Mặc định 32." rules={[{ required: true, message: 'Nhập hệ số K' }]}>
            <InputNumber min={ELO_K_MIN} max={ELO_K_MAX} precision={0} />
          </Form.Item>
          <Form.Item name="eloInitialRating" label="Điểm khởi đầu" extra="Điểm của VĐV chưa có trận nào. Mặc định 1500." rules={[{ required: true, message: 'Nhập điểm khởi đầu' }]}>
            <InputNumber min={ELO_INITIAL_MIN} max={ELO_INITIAL_MAX} precision={0} suffix="điểm" />
          </Form.Item>
        </>
      ) : (
        children
      )}
    </>
  );
}
