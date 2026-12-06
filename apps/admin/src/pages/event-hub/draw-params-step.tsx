import { Flex, Form, InputNumber, Radio, type FormInstance } from 'antd';
import { ADVANCE_PER_GROUP_OPTIONS, bestPlacedFieldLabel, MAX_GROUP_SIZE, MIN_GROUP_SIZE } from './draw-labels';
import type { EntrySubEvent } from './entry-labels';
import { DrawGroupRulesFields } from './draw-group-rules-fields';
import { DrawKnockoutRulesFields } from './draw-knockout-rules-fields';
import { DrawSeedCountPresets } from './draw-seed-count-presets';
import { DrawUnitOutlookAlert } from './draw-unit-outlook-alert';
import type { DrawKind, UnitOutlook } from './draw-types';
import type { DrawParamValues } from './use-draw-preview';

type ParamField = keyof DrawParamValues;
/** Fields that decide which wizard steps a kind has; the group and knockout rule switches below are extra. */
type SizingField = Exclude<ParamField, 'groupSeedingMode' | 'separateByUnit' | 'balanceByesByHalf'>;
type PlainField = Exclude<SizingField, 'advancePerGroup' | 'bestPlacedCount'>;

/** Which inputs a draw kind needs; the main draw of a group stage takes its players from the groups. */
export function paramFieldsFor(kind: DrawKind, subEvent: EntrySubEvent): SizingField[] {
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
  /** MAIN preview: bracket size and entries, which cap the seed-count shortcuts. */
  size?: number | null;
  entryCount?: number;
  /** GROUP preview: shown as a warning while unit separation is on; left out while the preview failed, so a stale outlook is never shown. */
  unitOutlook?: UnitOutlook;
  onChange: (values: DrawParamValues, changed: ParamField | undefined) => void;
}

/** Starting values come from the preview response (AppSetting draw.*), never from the UI. */
export function DrawParamsStep({ form, kind, subEvent, initialValues, groupCount, size, entryCount, unitOutlook, onChange }: DrawParamsStepProps) {
  const fields = paramFieldsFor(kind, subEvent);
  const advance = Form.useWatch('advancePerGroup', form) ?? initialValues.advancePerGroup;
  const separate = Form.useWatch('separateByUnit', form) ?? initialValues.separateByUnit;
  // A shortcut sets the field directly, which antd does not report as a change: pass it on like a typed value.
  const pickSeedCount = (seedCount: number) => {
    form.setFieldValue('seedCount', seedCount);
    onChange(form.getFieldsValue(), 'seedCount');
  };

  const renderField = (name: SizingField) => {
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
    if (name === 'seedCount' && kind === 'MAIN') {
      return (
        <Form.Item key={name} label={label} extra={extra}>
          <Flex vertical gap="small" align="start">
            <Form.Item name={name} noStyle>
              <InputNumber<number> min={min} max={max} precision={0} aria-label={label} />
            </Form.Item>
            <DrawSeedCountPresets size={size} entryCount={entryCount} onPick={pickSeedCount} />
          </Flex>
        </Form.Item>
      );
    }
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
      {kind === 'GROUP' && (
        <>
          <DrawGroupRulesFields />
          {separate && <DrawUnitOutlookAlert outlook={unitOutlook} />}
        </>
      )}
      {kind === 'MAIN' && <DrawKnockoutRulesFields groupFed={fields.length === 0} />}
    </Form>
  );
}
