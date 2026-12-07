import styles from './stream-icon.module.css';

/** Camera glyph for "this match has a stream link"; decorative inside the card link, named for screen readers. */
export function StreamIcon({ label, className }: { label: string; className?: string }) {
  return (
    <span className={className ? `${styles.icon} ${className}` : styles.icon} role="img" aria-label={label} title={label}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="currentColor">
        <path d="M1.5 4A1.5 1.5 0 0 1 3 2.5h6A1.5 1.5 0 0 1 10.5 4v1.6l3.2-1.9a.5.5 0 0 1 .8.4v7.8a.5.5 0 0 1-.8.4l-3.2-1.9V12A1.5 1.5 0 0 1 9 13.5H3A1.5 1.5 0 0 1 1.5 12V4Z" />
      </svg>
    </span>
  );
}
