'use client';

import { answerLimits, type AnswerErrorCode, type RegistrationQuestion } from '@kamito/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { pickLocalized } from '../../i18n/pick-localized';
import type { AuthActionState } from '../../lib/public-auth/auth-action-state';
import { AuthField } from '../auth/auth-field';
import contactStyles from '../content/contact-form.module.css';
import { AccountSelectField } from './account-select-field';
import styles from './account.module.css';
import { type AnswerValues, answerError } from './registration-form-state';

type AnswerErrors = Record<string, AnswerErrorCode>;

/** Room for spaces and dots around the 15 digits the API allows. */
const PHONE_INPUT_MAX = 20;

/**
 * What the visitor typed per question, plus the API's per-question refusals of the last submit. An error is dropped as soon as its
 * answer changes. Any refusal refetches the page's context once for that result: the organizer may have added a question, made one
 * required or changed its options meanwhile, and the form must then show the current questions.
 */
export function useAnswers(state: AuthActionState) {
  const router = useRouter();
  const [values, setValues] = useState<AnswerValues>({});
  const [errors, setErrors] = useState<AnswerErrors>({});
  const handled = useRef<AuthActionState | null>(null);
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    const refused = state.answerErrors ?? {};
    setErrors(refused);
    if (Object.keys(refused).length > 0) router.refresh();
  }, [state, router]);
  const setValue = (id: string, value: string | boolean) => {
    setValues((current) => ({ ...current, [id]: value }));
    setErrors((current) => {
      if (!(id in current)) return current;
      const rest = { ...current };
      delete rest[id];
      return rest;
    });
  };
  return { values, errors, setValue };
}

interface QuestionFieldsProps {
  locale: Locale;
  copy: Dictionary['account'];
  questions: readonly RegistrationQuestion[];
  values: AnswerValues;
  errors: AnswerErrors;
  onChange: (id: string, value: string | boolean) => void;
  /** `useFormResetKey` of the registration form: ticks are mounted again after a submit. */
  resetKey: number;
}

/** The event's questions, in the organizer's order, after the player and partner fields. Posted as `answer.<id>`; the ids ride in hidden fields. */
export function RegistrationQuestionFields({ locale, copy, questions, values, errors, onChange, resetKey }: QuestionFieldsProps) {
  const t = copy.register;
  if (questions.length === 0) return null;
  /** A wrong answer is named once typed; an empty required one is the submit gate's job. The API's refusal comes after the last submit. */
  const messageOf = (question: RegistrationQuestion): string | undefined => {
    const typed = answerError(question, values[question.id]);
    const code = typed && typed !== 'required' ? typed : errors[question.id];
    if (!code) return undefined;
    if (code === 'invalid' && question.type === 'PHONE') return t.answerErrors.phone;
    if (code === 'invalid' && (question.type === 'TEXT' || question.type === 'PARAGRAPH')) return copy.newProfile.fields.unsafe;
    return t.answerErrors[code];
  };
  return (
    <>
      <input type="hidden" name="answerIds" value={questions.map((question) => question.id).join(' ')} />
      <input type="hidden" name="answerYesNo" value={questions.filter((question) => question.type === 'YES_NO').map((question) => question.id).join(' ')} />
      {questions.map((question) => {
        const name = `answer.${question.id}`;
        const text = pickLocalized(locale, question.label, question.labelEn);
        const label = question.required ? text : `${text} ${t.optional}`;
        const error = messageOf(question);
        const value = values[question.id];
        const shown = typeof value === 'string' ? value : '';
        const common = { name, label, error, required: question.required };
        switch (question.type) {
          case 'PARAGRAPH':
            return <ParagraphField key={question.id} {...common} value={shown} onChange={(next) => onChange(question.id, next)} />;
          case 'CHOICE':
            return (
              <AccountSelectField key={question.id} {...common} value={(question.options ?? []).includes(shown) ? shown : ''} onChange={(event) => onChange(question.id, event.target.value)}>
                <option value="" disabled={question.required && !error} />
                {(question.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}
              </AccountSelectField>
            );
          case 'YES_NO':
            return <TickField key={`${question.id}-${resetKey}`} {...common} checked={value === true} onChange={(next) => onChange(question.id, next)} />;
          case 'PHONE':
            return <AuthField key={question.id} {...common} type="tel" autoComplete="tel" maxLength={PHONE_INPUT_MAX} value={shown} onChange={(event) => onChange(question.id, event.target.value)} />;
          default:
            return <AuthField key={question.id} {...common} maxLength={answerLimits.TEXT} autoComplete="off" value={shown} onChange={(event) => onChange(question.id, event.target.value)} />;
        }
      })}
    </>
  );
}

interface ParagraphFieldProps {
  name: string;
  label: string;
  error?: string;
  required: boolean;
  value: string;
  onChange: (value: string) => void;
}

/** A textarea in the same .field grid as AuthField (label by htmlFor, error linked through aria-describedby). */
function ParagraphField({ name, label, error, required, value, onChange }: ParagraphFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id} name={name} required={required} maxLength={answerLimits.PARAGRAPH} value={value} onChange={(event) => onChange(event.target.value)}
        className={`${styles.control} ${contactStyles.textarea}`} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
      />
      {error && <span id={errorId} className={styles.error}>{error}</span>}
    </div>
  );
}

interface TickFieldProps {
  name: string;
  label: string;
  error?: string;
  required: boolean;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** A yes/no question: the consent tick, with its refusal under it (linked through aria-describedby like AuthField). */
function TickField({ name, label, error, required, checked, onChange }: TickFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className={styles.field}>
      <label className={styles.consent}>
        <input
          type="checkbox" name={name} required={required} checked={checked} onChange={(event) => onChange(event.target.checked)}
          className={styles.checkbox} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
        />
        <span>{label}</span>
      </label>
      {error && <span id={errorId} className={styles.error}>{error}</span>}
    </div>
  );
}
