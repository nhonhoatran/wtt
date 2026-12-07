import { statusText, type StatusInput } from './live-point-view';
import styles from './umpire-scoring.module.css';

/** Fixed-height line: what is saved and what only this phone holds. Only the offline state is announced. */
export function UmpireStatusLine(props: StatusInput) {
  const offline = props.offline && props.queued > 0;
  return (
    <p className={styles.status} role={offline ? 'status' : undefined} style={{ color: offline ? 'var(--u-warn)' : 'var(--u-muted)', fontWeight: offline ? 600 : 400 }}>
      {statusText(props)}
    </p>
  );
}
