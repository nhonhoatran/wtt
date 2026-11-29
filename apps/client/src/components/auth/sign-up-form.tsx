'use client';

import { PUBLIC_EMAIL_MAX, PUBLIC_NAME_MAX, PUBLIC_PASSWORD_MAX, PUBLIC_PASSWORD_MIN, PUBLIC_PRIVACY_PAGE_SLUG } from '@kamito/shared';
import Link from 'next/link';
import { useState } from 'react';
import type { Dictionary } from '../../i18n/get-dictionary';
import { format } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { AuthAction } from '../../lib/public-auth/auth-action-state';
import { AuthField } from './auth-field';
import { AuthFormMessages } from './auth-form-messages';
import styles from './auth-form.module.css';
import { HoneypotField } from './honeypot-field';
import { ResendVerificationForm } from './resend-verification-form';
import { useAuthAction } from './use-auth-action';

/** `newTabLabel` is the screen-reader note for the privacy link (pass `t.nav.opensInNewTab`). */
export function SignUpForm({ locale, copy, action, resendAction, newTabLabel = '' }: { locale: Locale; copy: Dictionary['auth']; action: AuthAction; resendAction: AuthAction; newTabLabel?: string }) {
  const [state, formAction, pending] = useAuthAction(action, copy);
  const [email, setEmail] = useState('');
  const [privacyBefore = '', privacyAfter = ''] = copy.signUp.privacyLabel.split('{link}');
  return (
    <>
      <form action={formAction} className={styles.form}>
        <input type="hidden" name="locale" value={locale} />
        <AuthFormMessages state={state} successFallback={copy.signUp.success} errorFallback={copy.common.error} />
        <AuthField name="name" label={copy.common.name} required minLength={2} maxLength={PUBLIC_NAME_MAX} autoComplete="name" error={state.fieldErrors?.name} />
        <AuthField name="email" type="email" label={copy.common.email} required maxLength={PUBLIC_EMAIL_MAX} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} error={state.fieldErrors?.email} />
        <AuthField name="password" type="password" label={copy.common.password} required minLength={PUBLIC_PASSWORD_MIN} maxLength={PUBLIC_PASSWORD_MAX} autoComplete="new-password" hint={format(copy.common.passwordHint, { min: PUBLIC_PASSWORD_MIN, max: PUBLIC_PASSWORD_MAX })} error={state.fieldErrors?.password} />
        <label className={styles.consent}>
          <input type="checkbox" name="acceptPrivacy" value="true" required className={styles.checkbox} />
          <span>
            {privacyBefore}
            <Link href={`/${locale}/pages/${PUBLIC_PRIVACY_PAGE_SLUG}`} target="_blank" rel="noopener" className="text-link">
              {copy.signUp.privacyLinkText}
              {newTabLabel && <span className="visually-hidden"> ({newTabLabel})</span>}
            </Link>
            {privacyAfter}
          </span>
        </label>
        <HoneypotField />
        <button type="submit" className={`btn-primary ${styles.button}`} disabled={pending}>{pending ? copy.common.sending : copy.signUp.submit}</button>
        <Link href={`/${locale}/sign-in`} className="text-link">{copy.signUp.signInLink}</Link>
      </form>
      {state.status === 'success' && <ResendVerificationForm locale={locale} copy={copy} action={resendAction} defaultEmail={email} />}
    </>
  );
}
