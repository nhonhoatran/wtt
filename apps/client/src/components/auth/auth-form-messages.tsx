import type { AuthActionState } from '../../lib/public-auth/auth-action-state';
import styles from './auth-form.module.css';

/** Success as role=status; form-level error as role=alert only when there are no field errors (ContactForm rule). */
export function AuthFormMessages({ state, successFallback, errorFallback }: { state: AuthActionState; successFallback: string; errorFallback: string }) {
  return (
    <>
      {state.status === 'success' && <p role="status" className={styles.success}>{state.message ?? successFallback}</p>}
      {state.status === 'error' && !state.fieldErrors && <p role="alert" className={styles.error}>{state.message ?? errorFallback}</p>}
    </>
  );
}
