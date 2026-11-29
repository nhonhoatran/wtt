'use client';

import { PLAYER_CLUB_MAX_LENGTH, PUBLIC_NEW_PROFILE_NAME_MAX } from '@kamito/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { NewProfileClaimAction } from '../../lib/public-account/account-action-types';
import { AuthField } from '../auth/auth-field';
import { AuthFormMessages } from '../auth/auth-form-messages';
import { useAuthAction } from '../auth/use-auth-action';
import styles from './account.module.css';
import { isNewProfileValid, todayIso } from './new-profile-form-state';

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
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [club, setClub] = useState('');
  const [today] = useState(() => todayIso());
  const t = copy.newProfile;
  const valid = isNewProfileValid({ fullName, gender, birthDate }, today);

  useEffect(() => {
    if (state.status !== 'success') return;
    setFullName('');
    setGender('');
    setBirthDate('');
    setClub('');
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
        <AuthField name="fullName" label={t.fullNameLabel} required maxLength={PUBLIC_NEW_PROFILE_NAME_MAX} autoComplete="off" value={fullName} onChange={(event) => setFullName(event.target.value)} />
        <fieldset className={styles.fieldset}>
          <legend>{t.genderLabel}</legend>
          <div className={styles.radioRow}>
            {([['MALE', t.genderMale], ['FEMALE', t.genderFemale]] as const).map(([value, label]) => (
              <label key={value} className={styles.radio}>
                <input type="radio" name="gender" value={value} required checked={gender === value} onChange={() => setGender(value)} className={styles.checkbox} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <AuthField name="birthDate" type="date" label={t.birthDateLabel} hint={t.birthDateHint} required min="1900-01-01" max={today} value={birthDate} onChange={(event) => setBirthDate(event.target.value)} />
        <AuthField name="club" label={t.clubLabel} hint={t.clubHint} maxLength={PLAYER_CLUB_MAX_LENGTH} autoComplete="organization" value={club} onChange={(event) => setClub(event.target.value)} />
        <p className={styles.meta}>{t.privacyNote}</p>
        <button type="submit" className={`btn-primary ${styles.button}`} disabled={pending || !valid}>{pending ? authCopy.common.sending : t.submit}</button>
      </form>
    </details>
  );
}
