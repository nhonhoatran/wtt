'use client';

import { PUBLIC_PASSWORD_MAX, PUBLIC_PASSWORD_MIN } from '@kamito/shared';
import Link from 'next/link';
import type { Dictionary } from '../../i18n/get-dictionary';
import { format } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { AuthAction } from '../../lib/public-auth/auth-action-state';
import { AuthField } from './auth-field';
import { AuthFormMessages } from './auth-form-messages';
import styles from './auth-form.module.css';
import { useAuthAction } from './use-auth-action';
import { useFragmentToken } from './use-fragment-token';

export function ResetPasswordForm({ locale, copy, action }: { locale: Locale; copy: Dictionary['auth']; action: AuthAction }) {
  const [state, formAction, pending] = useAuthAction(action, copy);
  const { token, ready } = useFragmentToken();
  const invalid = state.code === 'INVALID_TOKEN';
  const missing = ready && !token && !invalid;
  const newLink = <Link href={`/${locale}/forgot-password`} className="text-link">{copy.forgot.title}</Link>;
  return (
    <>
      <noscript><p role="alert" className={styles.error}>{copy.common.jsRequired}</p></noscript>
      {missing && <p role="alert" className={styles.error}>{copy.reset.missingToken}</p>}
      {invalid && <p role="alert" className={styles.error}>{state.message ?? copy.reset.invalid}</p>}
      {token && !invalid && (
        <form action={formAction} className={styles.form}>
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="token" value={token} />
          <AuthFormMessages state={state} successFallback="" errorFallback={copy.common.error} />
          <AuthField name="newPassword" type="password" label={copy.common.newPassword} required minLength={PUBLIC_PASSWORD_MIN} maxLength={PUBLIC_PASSWORD_MAX} autoComplete="new-password" hint={format(copy.common.passwordHint, { min: PUBLIC_PASSWORD_MIN, max: PUBLIC_PASSWORD_MAX })} error={state.fieldErrors?.password} />
          <button type="submit" className={`btn-primary ${styles.button}`} disabled={pending}>{pending ? copy.common.sending : copy.reset.submit}</button>
        </form>
      )}
      {(missing || invalid) && newLink}
    </>
  );
}
