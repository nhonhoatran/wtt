'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { NewProfileClaimAction } from '../../lib/public-account/account-action-types';
import { AuthFormMessages } from '../auth/auth-form-messages';
import { useAuthAction } from '../auth/use-auth-action';
import styles from './account.module.css';
import { EMPTY_NEW_PROFILE_VALUES, NewProfileFields, type NewProfileFieldValues, useFormResetKey } from './new-profile-fields';
import { isNewProfileValid, todayIso } from './new-profile-form-state';
import { hasUnsafeText } from './registration-form-state';

interface NewProfileRequestFormProps {
  locale: Locale;
  copy: Dictionary['account'];
  authCopy: Dictionary['auth'];
  action: NewProfileClaimAction;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Disclosure with the "new player" request; opens by itself after a lookup found nobody. */
export function NewProfileRequestForm({ locale, copy, authCopy, action, open, onOpenChange }: NewProfileRequestFormProps) {
  const router = useRouter();
  const [state, formAction, pending] = useAuthAction(action, authCopy);
  const [values, setValues] = useState<NewProfileFieldValues>(EMPTY_NEW_PROFILE_VALUES);
  const [today] = useState(() => todayIso());
  const t = copy.newProfile;
  const valid = isNewProfileValid(values, today) && !hasUnsafeText(values.fullName) && !hasUnsafeText(values.club);
  const resetKey = useFormResetKey(state);

  useEffect(() => {
    if (state.status !== 'success') return;
    setValues(EMPTY_NEW_PROFILE_VALUES);
    router.refresh();
  }, [state, router]);

  return (
    <details className={styles.disclosure} open={open} onToggle={(event) => onOpenChange(event.currentTarget.open)}>
      <summary className={styles.summary}>{t.toggle}</summary>
      <form action={formAction} className={styles.form}>
        <input type="hidden" name="locale" value={locale} />
        <h3 className={styles.name}>{t.title}</h3>
        <p className={styles.meta}>{t.intro}</p>
        <AuthFormMessages state={state} successFallback={t.sent} errorFallback={copy.errors.generic} />
        <NewProfileFields copy={t} values={values} onChange={(patch) => setValues((current) => ({ ...current, ...patch }))} today={today} resetKey={resetKey} />
        <p className={styles.meta}>{t.privacyNote}</p>
        <button type="submit" className={`btn-primary ${styles.button}`} disabled={pending || !valid}>{pending ? authCopy.common.sending : t.submit}</button>
      </form>
    </details>
  );
}
