'use client';

import { PUBLIC_EMAIL_MAX } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { AuthAction } from '../../lib/public-auth/auth-action-state';
import { AuthField } from './auth-field';
import { AuthFormMessages } from './auth-form-messages';
import styles from './auth-form.module.css';
import { HoneypotField } from './honeypot-field';
import { useAuthAction } from './use-auth-action';

/** `defaultEmail` prefills the field when shown after a failed sign-in / sign-up. */
export function ResendVerificationForm({ locale, copy, action, defaultEmail }: { locale: Locale; copy: Dictionary['auth']; action: AuthAction; defaultEmail?: string }) {
  const [state, formAction, pending] = useAuthAction(action, copy);
  return (
    <form action={formAction} className={styles.form}>
      <h2 className="section-title">{copy.resend.title}</h2>
      <input type="hidden" name="locale" value={locale} />
      <AuthFormMessages state={state} successFallback={copy.resend.success} errorFallback={copy.common.error} />
      <AuthField name="email" type="email" label={copy.common.email} required maxLength={PUBLIC_EMAIL_MAX} autoComplete="email" defaultValue={defaultEmail} error={state.fieldErrors?.email} />
      <HoneypotField />
      <button type="submit" className={`btn-primary ${styles.button}`} disabled={pending}>{pending ? copy.common.sending : copy.resend.submit}</button>
    </form>
  );
}
