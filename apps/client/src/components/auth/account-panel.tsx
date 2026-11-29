'use client';

import { PUBLIC_NAME_MAX, type PublicAccountUser } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import { format } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { AuthAction } from '../../lib/public-auth/auth-action-state';
import { AuthField } from './auth-field';
import { AuthFormMessages } from './auth-form-messages';
import styles from './auth-form.module.css';
import { useAuthAction } from './use-auth-action';

function memberSince(copy: Dictionary['auth'], locale: Locale, createdAt: string): string | null {
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return null;
  // UTC keeps server and client renders identical.
  return format(copy.account.memberSince, { date: new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(created) });
}

/** `action` updates the display name; `signOutAction` is a separate form. */
export function AccountPanel({ locale, copy, action, user, signOutAction }: { locale: Locale; copy: Dictionary['auth']; action: AuthAction; user: PublicAccountUser; signOutAction: AuthAction }) {
  const [state, formAction, pending] = useAuthAction(action, copy);
  const [signOutState, signOutFormAction, signingOut] = useAuthAction(signOutAction, copy);
  const since = memberSince(copy, locale, user.createdAt);
  return (
    <>
      <form action={formAction} className={styles.form}>
        <input type="hidden" name="locale" value={locale} />
        <p><strong>{copy.account.emailLabel}</strong>: {user.email}</p>
        {since && <p>{since}</p>}
        <AuthFormMessages state={state} successFallback={copy.account.saved} errorFallback={copy.common.error} />
        <AuthField name="name" label={copy.account.nameLabel} required minLength={2} maxLength={PUBLIC_NAME_MAX} autoComplete="name" defaultValue={user.name} error={state.fieldErrors?.name} />
        <button type="submit" className={`btn-primary ${styles.button}`} disabled={pending}>{pending ? copy.common.sending : copy.account.saveName}</button>
      </form>
      <form action={signOutFormAction} className={styles.form}>
        <input type="hidden" name="locale" value={locale} />
        {signOutState.status === 'error' && <p role="alert" className={styles.error}>{signOutState.message ?? copy.common.error}</p>}
        <button type="submit" className={`btn-outline ${styles.button}`} disabled={signingOut}>{signingOut ? copy.common.sending : copy.account.signOut}</button>
      </form>
    </>
  );
}
