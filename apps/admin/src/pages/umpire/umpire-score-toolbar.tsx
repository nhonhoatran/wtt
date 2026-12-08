import { EditOutlined, SwapOutlined, UndoOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import styles from './umpire-scoring.module.css';

interface UmpireScoreToolbarProps {
  canUndo: boolean;
  canEdit: boolean;
  onUndo: () => void;
  onEdit: () => void;
  onSwap: () => void;
}

export function UmpireScoreToolbar({ canUndo, canEdit, onUndo, onEdit, onSwap }: UmpireScoreToolbarProps) {
  return (
    <div className={styles.toolbar}>
      <Button size="large" icon={<UndoOutlined />} disabled={!canUndo} onClick={onUndo}>
        Hoàn tác
      </Button>
      <Button size="large" icon={<EditOutlined />} disabled={!canEdit} onClick={onEdit}>
        Sửa tỷ số ván
      </Button>
      <Button size="large" icon={<SwapOutlined />} onClick={onSwap}>
        Đổi bên
      </Button>
    </div>
  );
}
