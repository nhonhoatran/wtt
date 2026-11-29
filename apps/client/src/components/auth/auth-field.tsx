import { type InputHTMLAttributes, useId } from 'react';
import styles from './auth-form.module.css';

type AuthFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'aria-invalid' | 'aria-describedby' | 'id'> & {
  name: string;
  label: string;
  error?: string;
  hint?: string;
};

/**
 * Label and control share a grid like ContactForm. Hint and error sit outside the <label> so the accessible
 * name is just the label text; both are linked to the input through aria-describedby.
 */
export function AuthField({ label, error, hint, ...input }: AuthFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <input {...input} id={id} className={styles.control} aria-invalid={Boolean(error)} aria-describedby={describedBy} />
      {hint && <span id={hintId} className={styles.hint}>{hint}</span>}
      {error && <span id={errorId} className={styles.error}>{error}</span>}
    </div>
  );
}
