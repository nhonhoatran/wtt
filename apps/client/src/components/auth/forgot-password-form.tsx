'use client';

import { PUBLIC_EMAIL_MAX } from '@kamito/shared';
import Link from 'next/link';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { AuthAction } from '../../lib/public-auth/auth-action-state';
import { AuthField } from './auth-field';
import { AuthFormMessages } from './auth-form-messages';
import styles from './auth-form.module.css';
import { HoneypotField } from './honeypot-field';
import { useAuthAction } from './use-auth-action';

export function ForgotPasswordForm({ locale, copy, action }: { locale: Locale; copy: Dictionary['auth']; action: AuthAction }) {
  const [state, formAction, pending] = useAuthAction(action, copy);
  return (
    <form action={formAction} className={styles.form}>
      <input type="hidden" name="locale" value={locale} />
      <AuthFormMessages state={state} successFallback={copy.forgot.success} errorFallback={copy.common.error} />
      <AuthField name="email" type="email" label={copy.common.email} required maxLength={PUBLIC_EMAIL_MAX} autoComplete="email" error={state.fieldErrors?.email} />
      <HoneypotField />
      <button type="submit" className={`btn-primary ${styles.button}`} disabled={pending}>{pending ? copy.common.sending : copy.forgot.submit}</button>
      <Link href={`/${locale}/sign-in`} className="text-link">{copy.signIn.title}</Link>
    </form>
  );
}
