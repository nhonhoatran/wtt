import { FullscreenOutlined, StepBackwardOutlined, StepForwardOutlined } from '@ant-design/icons';
import { Button, Segmented, Space } from 'antd';
import { useConfirmAction } from '../../components/confirm-action-button';
import { AUTOPLAY_SPEEDS, type AutoplaySpeed } from './use-draw-reveal-autoplay';
import styles from './draw-reveal.module.css';

interface DrawRevealControlsProps {
  step: number;
  total: number;
  playing: boolean;
  speed: AutoplaySpeed;
  /** Fullscreen: `supported` hides the button where the API is missing; `idle` fades the bar. */
  fullscreen: { supported: boolean; idle: boolean; toggle: () => void };
  onNext: () => void;
  onBack: () => void;
  onPotEnd: () => void;
  onTogglePlay: () => void;
  onSpeed: (speed: AutoplaySpeed) => void;
  onRestart: () => void;
}

/** Bottom bar: the presenter's buttons (keys do the same, see use-draw-reveal-keys). */
export function DrawRevealControls({ step, total, playing, speed, fullscreen, onNext, onBack, onPotEnd, onTogglePlay, onSpeed, onRestart }: DrawRevealControlsProps) {
  const confirmAction = useConfirmAction();
  const atEnd = step >= total;
  const restart = () => confirmAction({ title: 'Về đầu?', content: 'Màn hình công bố lại từ đầu; kết quả bốc thăm không đổi.', okText: 'Về đầu', danger: false, onConfirm: async () => onRestart() });
  return (
    <div className={styles.controls} data-idle={fullscreen.idle || undefined} role="toolbar" aria-label="Điều khiển bốc thăm trực quan">
      <Button size="large" icon={<StepBackwardOutlined />} disabled={step === 0} onClick={onBack}>
        Lùi
      </Button>
      <Button size="large" type="primary" icon={<StepForwardOutlined />} disabled={atEnd} onClick={onNext}>
        {step === 0 ? 'Bắt đầu' : 'Tiếp'}
      </Button>
      <Button size="large" disabled={atEnd} onClick={onPotEnd}>
        Hiện hết nhóm này
      </Button>
      <Space size="small">
        <Button size="large" type={playing ? 'primary' : 'default'} ghost={playing} disabled={atEnd} aria-pressed={playing} onClick={onTogglePlay}>
          Tự chạy
        </Button>
        <Segmented
          size="large"
          aria-label="Tốc độ tự chạy"
          value={speed}
          options={AUTOPLAY_SPEEDS.map((seconds) => ({ value: seconds, label: `${seconds} giây` }))}
          onChange={(value) => onSpeed(value as AutoplaySpeed)}
        />
      </Space>
      <Button size="large" disabled={step === 0} onClick={restart}>
        Về đầu
      </Button>
      {fullscreen.supported && (
        <Button size="large" icon={<FullscreenOutlined />} onClick={fullscreen.toggle}>
          Toàn màn hình
        </Button>
      )}
    </div>
  );
}
