import { Typography } from 'antd';
import { StatusTag } from '../../components/status-tag';
import { DRAW_STATUS_COLORS, DRAW_STATUS_LABELS } from '../event-hub/draw-labels';
import type { DrawSummary } from '../event-hub/draw-types';
import { DrawRevealThemeToggle } from './draw-reveal-theme-toggle';
import { DrawRevealLogo } from './draw-reveal-logo';
import type { RevealOptions } from './draw-reveal-plan';
import type { RevealTheme } from './draw-reveal-theme';
import styles from './draw-reveal.module.css';

interface DrawRevealHeaderProps {
  siteName: string;
  eventName: string | undefined;
  title: string;
  status: DrawSummary['status'];
  step: number;
  total: number;
  options: RevealOptions | undefined;
  theme: RevealTheme;
  onToggleTheme: () => void;
}

/** Brand logo, event and draw title on the left; progress and the Sáng/Tối switch on the right. */
export function DrawRevealHeader({ siteName, eventName, title, status, step, total, options, theme, onToggleTheme }: DrawRevealHeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.headLeft}>
        <DrawRevealLogo options={options} siteName={siteName} theme={theme} />
        <div>
          <Typography.Text className={styles.muted}>{[siteName, eventName].filter(Boolean).join(' · ')}</Typography.Text>
          <h1 className={styles.title}>{title} <StatusTag status={status} labels={DRAW_STATUS_LABELS} colors={DRAW_STATUS_COLORS} /></h1>
        </div>
      </div>
      <div className={styles.headRight}>
        <Typography.Text strong aria-label="Tiến độ">Lượt {step}/{total}</Typography.Text>
        <DrawRevealThemeToggle theme={theme} onToggle={onToggleTheme} />
      </div>
    </header>
  );
}
