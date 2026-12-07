import { statusText, type StatusInput } from './live-point-view';
import styles from './umpire-scoring.module.css';

/**
 * Fixed-height line: what is saved and what only this phone holds. The polite live region is always in the page and speaks only
 * when something is held back (offline or server error), so the taps themselves stay quiet.
 */
export function UmpireStatusLine(props: StatusInput) {
  const text = statusText(props);
  const warn = props.pending > 0 && (props.offline || props.serverError);
  return (
    <>
      <p className={styles.status} aria-hidden="true" style={{ color: warn ? 'var(--u-warn)' : 'var(--u-muted)', fontWeight: warn ? 600 : 400 }}>
        {text}
      </p>
      <span className={styles.srOnly} role="status" aria-live="polite">
        {warn ? text : ''}
      </span>
    </>
  );
}
