'use client';

import { PUBLIC_EMAIL_MAX, PUBLIC_PASSWORD_MAX } from '@kamito/shared';
import Link from 'next/link';
import { useState } from 'react';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { AuthAction } from '../../lib/public-auth/auth-action-state';
import { AuthField } from './auth-field';
import { AuthFormMessages } from './auth-form-messages';
import styles from './auth-form.module.css';
import { ResendVerificationForm } from './resend-verification-form';
import { useAuthAction } from './use-auth-action';

export function SignInForm({ locale, copy, action, resendAction, resetDone = false, next }: { locale: Locale; copy: Dictionary['auth']; action: AuthAction; resendAction: AuthAction; resetDone?: boolean; next?: string }) {
  const [state, formAction, pending] = useAuthAction(action, copy);
  // Controlled so the address survives the post-action form reset and can prefill the resend form.
  const [email, setEmail] = useState('');
  const notVerified = state.status === 'error' && state.code === 'EMAIL_NOT_VERIFIED';
  return (
    <>
      <form action={formAction} className={styles.form}>
        <input type="hidden" name="locale" value={locale} />
        {next && <input type="hidden" name="next" value={next} />}
        {next && <p role="status" className={styles.success}>{copy.signIn.continueToRegister}</p>}
        {resetDone && <p role="status" className={styles.success}>{copy.signIn.resetDone}</p>}
        <AuthFormMessages state={state} successFallback="" errorFallback={copy.signIn.invalid} />
        <AuthField name="email" type="email" label={copy.common.email} required maxLength={PUBLIC_EMAIL_MAX} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} error={state.fieldErrors?.email} />
        <AuthField name="password" type="password" label={copy.common.password} required maxLength={PUBLIC_PASSWORD_MAX} autoComplete="current-password" error={state.fieldErrors?.password} />
        <button type="submit" className={`btn-primary ${styles.button}`} disabled={pending}>{pending ? copy.common.sending : copy.signIn.submit}</button>
        <Link href={`/${locale}/forgot-password`} className="text-link">{copy.signIn.forgotLink}</Link>
        <Link href={`/${locale}/sign-up`} className="text-link">{copy.signIn.signUpLink}</Link>
      </form>
      {notVerified && <ResendVerificationForm locale={locale} copy={copy} action={resendAction} defaultEmail={email} />}
    </>
  );
}
