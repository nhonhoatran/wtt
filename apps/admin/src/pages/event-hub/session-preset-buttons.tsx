import { Button, Flex, Form } from 'antd';
import type { SessionPresetView } from '@kamito/shared';
import { useSessionPresets } from './use-session-presets';

/** "Sáng / Chiều / Tối": prefill name, English name and start time of a new session. Nothing is saved until the form is. */
export function SessionPresetButtons({ onPick }: { onPick: (preset: SessionPresetView) => void }) {
  const presets = useSessionPresets();
  if (!presets.data || presets.data.length === 0) return null;
  return (
    <Form.Item label="Buổi nhanh" extra="Điền sẵn tên và giờ bắt đầu.">
      <Flex gap="small" wrap role="group" aria-label="Buổi nhanh">
        {presets.data.map((preset) => (
          <Button key={preset.key} size="small" onClick={() => onPick(preset)}>
            {preset.name} {preset.startTime}
          </Button>
        ))}
      </Flex>
    </Form.Item>
  );
}
