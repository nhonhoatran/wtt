import { type ReactNode, type SelectHTMLAttributes, useId } from 'react';
import styles from './account.module.css';

type SelectFieldProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className' | 'aria-invalid' | 'aria-describedby' | 'id'> & {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
};

/** Native select in the same .field grid as AuthField: label by htmlFor, hint and error linked through aria-describedby. */
export function AccountSelectField({ label, hint, error, children, ...select }: SelectFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <select {...select} id={id} className={styles.control} aria-invalid={Boolean(error)} aria-describedby={describedBy}>{children}</select>
      {hint && <span id={hintId} className={styles.hint}>{hint}</span>}
      {error && <span id={errorId} className={styles.error}>{error}</span>}
    </div>
  );
}
