import { BulbOutlined } from '@ant-design/icons';
import { Segmented } from 'antd';
import type { RevealTheme } from './draw-reveal-theme';

/** "Sáng / Tối" switch of this screen only (key T does the same). Never saved to the settings. */
export function DrawRevealThemeToggle({ theme, onToggle }: { theme: RevealTheme; onToggle: () => void }) {
  return (
    <Segmented
      aria-label="Giao diện màn hình (phím T)"
      value={theme}
      options={[{ value: 'light', label: 'Sáng', icon: <BulbOutlined /> }, { value: 'dark', label: 'Tối' }]}
      onChange={(value) => { if (value !== theme) onToggle(); }}
    />
  );
}
