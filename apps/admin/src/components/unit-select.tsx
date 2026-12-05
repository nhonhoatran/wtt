import { Select, type SelectProps } from 'antd';
import { useCatalogSelect } from '../resources/events/use-catalog-options';

export const unitLabel = (unit: { code: string; name: string }) => `${unit.code} – ${unit.name}`;

type UnitSelectProps = Omit<SelectProps<string>, 'value' | 'onChange' | 'options' | 'showSearch' | 'filterOption' | 'onSearch' | 'loading'> & {
  value?: string | null;
  onChange?: (unitId: string | null) => void;
};

/** Search-as-you-type over the active units; a unit already chosen stays listed even if it was switched off since. */
export function UnitSelect({ value, onChange, placeholder = 'Chọn đơn vị', ...rest }: UnitSelectProps) {
  const units = useCatalogSelect('units', { labelOf: (row) => unitLabel(row as unknown as { code: string; name: string }), selected: value });
  return <Select<string> allowClear placeholder={placeholder} {...rest} {...units.selectProps} value={value ?? undefined} onChange={(next) => onChange?.(next ?? null)} />;
}
