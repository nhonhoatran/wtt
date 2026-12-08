import { Alert } from 'antd';
import { useEffect, useState } from 'react';
import { BLOCK_TEXT, type TapBlock } from './live-point-view';
import styles from './umpire-scoring.module.css';

export interface UmpireAlertProps {
  problem: string | null;
  notice: string | null;
  block: TapBlock | null;
  /** The result banner is on screen. */
  spare?: boolean;
  onDismissProblem: () => void;
  onDismissNotice: () => void;
}

const SHORT_SCREEN = '(max-height: 700px)';

/** True on a short phone (same breakpoint as the CSS). */
function useShortScreen(): boolean {
  const [short, setShort] = useState(() => typeof window !== 'undefined' && window.matchMedia(SHORT_SCREEN).matches);
  useEffect(() => {
    const query = window.matchMedia(SHORT_SCREEN);
    const update = () => setShort(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return short;
}

function AlertFor({ problem, notice, block, onDismissProblem, onDismissNotice }: UmpireAlertProps) {
  if (problem) return <Alert type="error" showIcon closable message={problem} onClose={onDismissProblem} />;
  if (notice) return <Alert type="warning" showIcon closable message={notice} onClose={onDismissNotice} />;
  if (block && block !== 'decided') return <Alert type={block === 'closed' ? 'info' : 'warning'} showIcon message={BLOCK_TEXT[block]} />;
  return null;
}

/** On a short phone, while the result banner shows, the reserved slot is given to the banner and messages float over the closed columns instead. */
const useFloating = (spare: boolean | undefined) => useShortScreen() && spare === true;

/** One message at a time in a space that is always reserved, so a conflict never moves the "+1" columns or the toolbar. */
export function UmpireAlertSlot(props: UmpireAlertProps) {
  const floating = useFloating(props.spare);
  return <div className={floating ? `${styles.alertSlot} ${styles.alertSlotSpare}` : styles.alertSlot}>{floating ? null : <AlertFor {...props} />}</div>;
}

/** Rendered inside the columns' box: takes no room in the flow, so a message never grows the page or moves "Hoàn tác". */
export function UmpireAlertOverlay(props: UmpireAlertProps) {
  const floating = useFloating(props.spare);
  if (!floating) return null;
  const shown = props.problem || props.notice || (props.block && props.block !== 'decided');
  return shown ? <div className={styles.alertOverlay}><AlertFor {...props} /></div> : null;
}
