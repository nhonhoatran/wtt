import { Button, Flex } from 'antd';

const SEED_COUNT_PRESETS = [2, 4, 8, 16];

interface DrawSeedCountPresetsProps {
  /** Bracket size of the preview; a draw seeds at most half of it (at least 1). */
  size: number | null | undefined;
  entryCount: number | undefined;
  onPick: (seedCount: number) => void;
}

/** Shortcuts for the usual seed counts under "Số hạt giống"; any other count is still typed in the field. */
export function DrawSeedCountPresets({ size, entryCount, onPick }: DrawSeedCountPresetsProps) {
  const max = Math.max(1, (size ?? 0) / 2);
  return (
    <Flex gap="small" wrap>
      {SEED_COUNT_PRESETS.map((count) => (
        <Button key={count} size="small" aria-label={`Đặt ${count} hạt giống`} disabled={count > max || count > (entryCount ?? 0)} onClick={() => onPick(count)}>
          {count}
        </Button>
      ))}
    </Flex>
  );
}
