'use client';

import { PLAYER_CLUB_MAX_LENGTH, PUBLIC_NEW_PROFILE_NAME_MAX } from '@kamito/shared';
import { useEffect, useState } from 'react';
import type { Dictionary } from '../../i18n/get-dictionary';
import { AuthField } from '../auth/auth-field';
import { hasUnsafeText } from './registration-form-state';
import styles from './account.module.css';

export interface NewProfileFieldValues {
  fullName: string;
  gender: string;
  birthDate: string;
  club: string;
}

export const EMPTY_NEW_PROFILE_VALUES: NewProfileFieldValues = { fullName: '', gender: '', birthDate: '', club: '' };

/**
 * React 19 resets a form after its action ran; a controlled checkbox or radio is then unticked while its state still says ticked.
 * The key changes with every action result, so those inputs are mounted again from the state.
 */
export function useFormResetKey(state: unknown): number {
  const [key, setKey] = useState(0);
  useEffect(() => { setKey((current) => current + 1); }, [state]);
  return key;
}

interface NewProfileFieldsProps {
  copy: Dictionary['account']['newProfile'];
  values: NewProfileFieldValues;
  onChange: (patch: Partial<NewProfileFieldValues>) => void;
  /** Max for the birth date input (today, YYYY-MM-DD). */
  today: string;
  /** Posted names get this prefix: `fullName` becomes `partnerFullName`. Also marks the person as someone else than the visitor. */
  prefix?: string;
  /** `useFormResetKey` of the surrounding form. */
  resetKey?: number;
  /** A men or women sub-event fixes the gender: shown, not editable, still posted. */
  lockedGender?: 'MALE' | 'FEMALE';
}

/** The four person fields of the account's "new player" request; also used for a typed doubles partner. */
export function NewProfileFields({ copy: t, values, onChange, today, prefix, lockedGender, resetKey }: NewProfileFieldsProps) {
  const name = (field: keyof NewProfileFieldValues) => (prefix ? `${prefix}${field[0]?.toUpperCase()}${field.slice(1)}` : field);
  const gender = lockedGender ?? values.gender;
  return (
    <>
      <AuthField name={name('fullName')} label={t.fullNameLabel} required maxLength={PUBLIC_NEW_PROFILE_NAME_MAX} autoComplete="off" value={values.fullName} onChange={(event) => onChange({ fullName: event.target.value })} error={hasUnsafeText(values.fullName) ? t.fields.unsafe : undefined} />
      <fieldset className={styles.fieldset}>
        <legend>{t.genderLabel}</legend>
        <div className={styles.radioRow}>
          {([['MALE', t.genderMale], ['FEMALE', t.genderFemale]] as const).map(([value, label]) => (
            <label key={`${value}-${resetKey ?? 0}`} className={styles.radio}>
              <input type="radio" name={lockedGender ? undefined : name('gender')} value={value} required={!lockedGender} disabled={Boolean(lockedGender)} checked={gender === value} onChange={() => onChange({ gender: value })} className={styles.checkbox} />
              <span>{label}</span>
            </label>
          ))}
        </div>
        {lockedGender && <input type="hidden" name={name('gender')} value={lockedGender} />}
      </fieldset>
      <AuthField name={name('birthDate')} type="date" label={t.birthDateLabel} hint={t.birthDateHint} required min="1900-01-01" max={today} value={values.birthDate} onChange={(event) => onChange({ birthDate: event.target.value })} />
      <AuthField name={name('club')} label={t.clubLabel} hint={prefix ? undefined : t.clubHint} maxLength={PLAYER_CLUB_MAX_LENGTH} autoComplete={prefix ? 'off' : 'organization'} value={values.club} onChange={(event) => onChange({ club: event.target.value })} error={hasUnsafeText(values.club) ? t.fields.unsafe : undefined} />
    </>
  );
}
