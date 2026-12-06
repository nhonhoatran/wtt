import { InputNumber, Select } from 'antd';
import type { SeedPin } from './draw-types';
import type { EntryRecord } from './entry-labels';
import type { PinTarget } from './use-draw-pins';

const PIN_INPUT_WIDTH = 96;

export type PinMode = 'position' | 'group';

interface DrawSeedPinCellProps {
  entry: EntryRecord;
  mode: PinMode;
  /** MAIN: bracket size, the highest position. */
  size?: number | null;
  /** GROUP: codes of the groups in the preview. */
  groupCodes: string[];
  pin: SeedPin | undefined;
  onChange: (target: PinTarget | null) => void;
}

/** Empty = the seed is drawn by the rules; a value places it before the draw (kept with the wizard, not saved per row). */
export function DrawSeedPinCell({ entry, mode, size, groupCodes, pin, onChange }: DrawSeedPinCellProps) {
  const label = `Ghim của ${entry.competitor.displayName}`;
  if (mode === 'group') {
    return (
      <Select<string>
        size="small"
        allowClear
        placeholder="Tự động"
        aria-label={label}
        value={pin && 'group' in pin ? pin.group : undefined}
        options={groupCodes.map((code) => ({ value: code, label: `Bảng ${code}` }))}
        onChange={(group) => onChange(group ? { group } : null)}
        style={{ width: PIN_INPUT_WIDTH }}
      />
    );
  }
  return (
    <InputNumber<number>
      size="small"
      min={1}
      max={size ?? undefined}
      precision={0}
      controls={false}
      placeholder="Tự động"
      aria-label={label}
      value={pin && 'position' in pin ? pin.position : null}
      onChange={(position) => onChange(position ? { position } : null)}
      style={{ width: PIN_INPUT_WIDTH }}
    />
  );
}
