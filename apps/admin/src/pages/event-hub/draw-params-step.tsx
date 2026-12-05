import { Form, InputNumber, Radio, type FormInstance } from 'antd';
import { ADVANCE_PER_GROUP_OPTIONS, bestPlacedFieldLabel, MAX_GROUP_SIZE, MIN_GROUP_SIZE } from './draw-labels';
import type { EntrySubEvent } from './entry-labels';
import type { DrawKind } from './draw-types';
import type { DrawParamValues } from './use-draw-preview';

type ParamField = keyof DrawParamValues;
type PlainField = Exclude<ParamField, 'advancePerGroup' | 'bestPlacedCount'>;

/** Which inputs a draw kind needs; the main draw of a group stage takes its players from the groups. */
export function paramFieldsFor(kind: DrawKind, subEvent: EntrySubEvent): ParamField[] {
  if (kind === 'GROUP') return ['seedCount', 'groupSize', 'groupCount', 'advancePerGroup', 'bestPlacedCount'];
  if (kind === 'QUALIFYING') return ['seedCount', 'qualifierCount'];
  if (subEvent.format === 'GROUP_KNOCKOUT') return [];
  return subEvent.hasQualifying ? ['seedCount', 'qualifierCount'] : ['seedCount'];
}

interface NumberField {
  label: string;
  extra?: string;
  min: number;
  max?: number;
}

const NUMBER_FIELDS: Record<PlainField, NumberField> = {
  seedCount: { label: 'Số hạt giống', min: 0 },
  qualifierCount: { label: 'Số suất dành cho vòng loại', extra: 'Các suất này để trống trong nhánh chính cho tới khi vòng loại xong.', min: 0 },
  groupSize: { label: 'Số VĐV mỗi bảng', extra: `Từ ${MIN_GROUP_SIZE} đến ${MAX_GROUP_SIZE} VĐV. Số bảng sẽ tính theo số này.`, min: MIN_GROUP_SIZE, max: MAX_GROUP_SIZE },
  groupCount: { label: 'Số bảng', extra: 'Sửa số bảng thì số VĐV mỗi bảng tính theo số này.', min: 1 },
};

interface DrawParamsStepProps {
  form: FormInstance<DrawParamValues>;
  kind: DrawKind;
  subEvent: EntrySubEvent;
  initialValues: DrawParamValues;
  /** Groups in the current preview; the best-placed seats must stay below it. */
  groupCount?: number | null;
  onChange: (values: DrawParamValues, changed: ParamField | undefined) => void;
}

/** Starting values come from the preview response (AppSetting draw.*), never from the UI. */
export function DrawParamsStep({ form, kind, subEvent, initialValues, groupCount, onChange }: DrawParamsStepProps) {
  const fields = paramFieldsFor(kind, subEvent);
  const advance = Form.useWatch('advancePerGroup', form) ?? initialValues.advancePerGroup;

  const renderField = (name: ParamField) => {
    if (name === 'advancePerGroup') {
      return (
        <Form.Item key={name} name={name} label="Số VĐV đi tiếp mỗi bảng">
          <Radio.Group options={ADVANCE_PER_GROUP_OPTIONS} />
        </Form.Item>
      );
    }
    if (name === 'bestPlacedCount') {
      return (
        <Form.Item
          key={name}
          name={name}
          label={bestPlacedFieldLabel(advance)}
          extra={`VĐV/cặp đứng thứ ${advance ? advance + 1 : 'kế tiếp'} có thành tích tốt nhất giữa các bảng được đi tiếp thêm. Để 0 nếu không dùng.`}
        >
          <InputNumber<number> min={0} max={groupCount ? groupCount - 1 : undefined} precision={0} />
        </Form.Item>
      );
    }
    const { label, extra, min, max } = NUMBER_FIELDS[name];
    return (
      <Form.Item key={name} name={name} label={label} extra={extra}>
        <InputNumber<number> min={min} max={max} precision={0} />
      </Form.Item>
    );
  };

  return (
    <Form<DrawParamValues>
      form={form}
      layout="vertical"
      initialValues={initialValues}
      onValuesChange={(changed, all) => onChange(all, Object.keys(changed)[0] as ParamField | undefined)}
    >
      {fields.map(renderField)}
    </Form>
  );
}
