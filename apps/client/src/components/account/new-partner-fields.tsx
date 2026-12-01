'use client';

import type { Dictionary } from '../../i18n/get-dictionary';
import styles from './account.module.css';
import { NewProfileFields } from './new-profile-fields';
import type { ProposedPartnerValues } from './registration-form-state';

interface NewPartnerFieldsProps {
  copy: Dictionary['account'];
  values: ProposedPartnerValues;
  onChange: (patch: Partial<ProposedPartnerValues>) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Max for the birth date input (today, YYYY-MM-DD). */
  today: string;
  lockedGender?: 'MALE' | 'FEMALE';
  /** `useFormResetKey` of the registration form. */
  resetKey: number;
  /** The partner-level message after a refused submit. */
  error?: string;
}

/**
 * Doubles partner without a profile: the four person fields plus the consent tick, inside the registration form.
 * The fields exist (and are posted, with `partnerMode`) only while the disclosure is open.
 */
export function NewPartnerFields({ copy, values, onChange, open, onOpenChange, today, lockedGender, resetKey, error }: NewPartnerFieldsProps) {
  return (
    <details className={styles.disclosure} open={open} onToggle={(event) => onOpenChange(event.currentTarget.open)}>
      <summary className={styles.summary}>{copy.register.partnerToggle}</summary>
      {open && (
        <fieldset className={styles.fieldset}>
          <legend>{copy.register.partnerLabel}</legend>
          <input type="hidden" name="partnerMode" value="typed" />
          <NewProfileFields
            copy={copy.newProfile} prefix="partner" values={values} onChange={onChange} today={today} lockedGender={lockedGender} resetKey={resetKey}
          />
          <p className={styles.meta}>{copy.newProfile.privacyNote}</p>
          <label key={resetKey} className={styles.consent}>
            <input type="checkbox" name="partnerConsent" required checked={values.consent} onChange={(event) => onChange({ consent: event.target.checked })} className={styles.checkbox} />
            <span>{copy.register.partnerConsent}</span>
          </label>
          {error && <p role="alert" className={styles.error}>{error}</p>}
        </fieldset>
      )}
    </details>
  );
}
