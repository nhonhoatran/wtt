import { Alert } from 'antd';
import { BLOCK_TEXT, type TapBlock } from './live-point-view';
import styles from './umpire-scoring.module.css';

interface UmpireAlertSlotProps {
  problem: string | null;
  notice: string | null;
  block: TapBlock | null;
  /** The result banner is on screen: on a short phone the empty slot gives its room to the banner. */
  spare?: boolean;
  onDismissProblem: () => void;
  onDismissNotice: () => void;
}

/** One message at a time in a space that is always reserved, so a conflict never moves the "+1" columns or the toolbar. */
export function UmpireAlertSlot({ problem, notice, block, spare = false, onDismissProblem, onDismissNotice }: UmpireAlertSlotProps) {
  const shown = problem ? (
    <Alert type="error" showIcon closable message={problem} onClose={onDismissProblem} />
  ) : notice ? (
    <Alert type="warning" showIcon closable message={notice} onClose={onDismissNotice} />
  ) : block && block !== 'decided' ? (
    <Alert type={block === 'closed' ? 'info' : 'warning'} showIcon message={BLOCK_TEXT[block]} />
  ) : null;
  return <div className={spare ? `${styles.alertSlot} ${styles.alertSlotSpare}` : styles.alertSlot}>{shown}</div>;
}
