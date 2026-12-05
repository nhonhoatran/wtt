'use client';

import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { AuthAction } from '../../lib/public-auth/auth-action-state';
import styles from './auth-form.module.css';
import { useAuthAction } from './use-auth-action';

/** Replaces every visitor-account page while `publicAccounts.enabled` is off. Sign-out stays so a visitor can clear the cookie. */
export function PublicAccountsClosedNotice({ locale, copy, signedIn, signOutAction }: { locale: Locale; copy: Dictionary['auth']; signedIn: boolean; signOutAction: AuthAction }) {
  const [state, formAction, pending] = useAuthAction(signOutAction, copy);
  return (
    <main id="content" className="container">
      <h1 className="page-title">{copy.closed.title}</h1>
      <p>{copy.closed.body}</p>
      {signedIn && (
        <form action={formAction} className={styles.form}>
          <input type="hidden" name="locale" value={locale} />
          {state.status === 'error' && <p role="alert" className={styles.error}>{state.message ?? copy.common.error}</p>}
          <button type="submit" className={`btn-outline ${styles.button}`} disabled={pending}>{pending ? copy.common.sending : copy.account.signOut}</button>
        </form>
      )}
    </main>
  );
}
