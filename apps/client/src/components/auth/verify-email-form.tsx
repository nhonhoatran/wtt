'use client';

import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { AuthAction } from '../../lib/public-auth/auth-action-state';
import { AuthFormMessages } from './auth-form-messages';
import styles from './auth-form.module.css';
import { ResendVerificationForm } from './resend-verification-form';
import { useAuthAction } from './use-auth-action';
import { useFragmentToken } from './use-fragment-token';

/** Explicit button press only (no auto-submit) so mail scanners that open the link cannot verify or sign anyone in. */
export function VerifyEmailForm({ locale, copy, action, resendAction }: { locale: Locale; copy: Dictionary['auth']; action: AuthAction; resendAction: AuthAction }) {
  const [state, formAction, pending] = useAuthAction(action, copy);
  const { token, ready } = useFragmentToken();
  const invalid = state.code === 'INVALID_TOKEN';
  const missing = ready && !token && !invalid;
  return (
    <>
      <noscript><p role="alert" className={styles.error}>{copy.common.jsRequired}</p></noscript>
      {missing && <p role="alert" className={styles.error}>{copy.verify.missingToken}</p>}
      {invalid && <p role="alert" className={styles.error}>{state.message ?? copy.verify.invalid}</p>}
      {token && !invalid && (
        <form action={formAction} className={styles.form}>
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="token" value={token} />
          <AuthFormMessages state={state} successFallback={copy.verify.intro} errorFallback={copy.common.error} />
          <button type="submit" className={`btn-primary ${styles.button}`} disabled={pending}>{pending ? copy.common.sending : copy.verify.submit}</button>
        </form>
      )}
      {(missing || invalid) && <ResendVerificationForm locale={locale} copy={copy} action={resendAction} />}
    </>
  );
}
