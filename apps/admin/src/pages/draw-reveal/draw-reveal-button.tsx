import { PlaySquareOutlined } from '@ant-design/icons';
import { Button, Tooltip } from 'antd';

export interface RevealLink {
  href: string;
  /** Balls the reveal would show; 0 disables the button. */
  ballCount: number;
}

/** "Bốc thăm trực quan": opens the reveal screen in a new tab; disabled while the draw has nobody to draw. */
export function DrawRevealButton({ href, ballCount }: RevealLink) {
  if (ballCount === 0) {
    return (
      <Tooltip title="Nhánh này chưa có VĐV để bốc">
        <span>
          <Button icon={<PlaySquareOutlined />} disabled>
            Bốc thăm trực quan
          </Button>
        </span>
      </Tooltip>
    );
  }
  return (
    <Button icon={<PlaySquareOutlined />} href={href} target="_blank" rel="noopener noreferrer">
      Bốc thăm trực quan
    </Button>
  );
}
