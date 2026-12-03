import { Form, Radio, Select, type FormInstance } from 'antd';
import { useEffect } from 'react';
import { useCatalogSelect, useDefaultCatalogRow } from '../../resources/events/use-catalog-options';
import { SUB_EVENT_FORMAT_OPTIONS, TEAM_FORMAT_OPTIONS } from './sub-event-labels';

interface SubEventFormatFieldsProps {
  form: FormInstance;
  /** Rule fields are frozen (the sub-event has a draw): read-only, and no default is filled in. */
  disabled?: boolean;
  /** A team ("Đồng đội") discipline: asks for the tie format, and the match format applies to each rubber. */
  team?: boolean;
}

/** Format radio + match format + (team only) tie format + (group stage only) scoring rule; the defaults come from the catalogs' isDefault rows. */
export function SubEventFormatFields({ form, disabled, team }: SubEventFormatFieldsProps) {
  const matchFormats = useCatalogSelect('match-formats', { selected: Form.useWatch('matchFormatId', form) });
  const rules = useCatalogSelect('group-scoring-rules', { selected: Form.useWatch('groupScoringRuleId', form) });
  const defaultMatchFormat = useDefaultCatalogRow('match-formats').data;
  const defaultRule = useDefaultCatalogRow('group-scoring-rules').data;

  useEffect(() => {
    if (disabled) return;
    const fill = (field: string, fallback: { id: string } | null | undefined) => {
      if (fallback && !form.getFieldValue(field)) form.setFieldValue(field, fallback.id);
    };
    fill('matchFormatId', defaultMatchFormat);
    if (form.getFieldValue('format') === 'GROUP_KNOCKOUT') fill('groupScoringRuleId', defaultRule);
  }, [form, disabled, defaultMatchFormat, defaultRule]);

  return (
    <>
      <Form.Item name="format" label="Thể thức thi đấu">
        <Radio.Group
          options={SUB_EVENT_FORMAT_OPTIONS}
          disabled={disabled}
          onChange={(event) => {
            if (event.target.value === 'GROUP_KNOCKOUT' && !form.getFieldValue('groupScoringRuleId')) {
              if (defaultRule) form.setFieldValue('groupScoringRuleId', defaultRule.id);
            }
          }}
        />
      </Form.Item>
      <Form.Item name="matchFormatId" label="Thể thức trận" extra={team ? 'Áp dụng cho từng trận trong trận đồng đội.' : undefined}>
        <Select {...matchFormats.selectProps} disabled={disabled} />
      </Form.Item>
      {team && (
        <Form.Item name="teamFormat" label="Thể thức đồng đội" rules={[{ required: true, message: 'Chọn thể thức đồng đội' }]}>
          <Select options={TEAM_FORMAT_OPTIONS} placeholder="Chọn" disabled={disabled} />
        </Form.Item>
      )}
      <Form.Item noStyle shouldUpdate={(prev, next) => prev.format !== next.format}>
        {({ getFieldValue }) =>
          getFieldValue('format') === 'GROUP_KNOCKOUT' ? (
            <Form.Item name="groupScoringRuleId" label="Luật vòng bảng">
              <Select {...rules.selectProps} disabled={disabled} />
            </Form.Item>
          ) : null
        }
      </Form.Item>
    </>
  );
}
