import styles from './umpire-scoring.module.css';

interface UmpireSideColumnProps {
  name: string;
  points: number | null;
  disabled: boolean;
  onTap: () => void;
}

/** One whole half of the screen is the "+1" button: the umpire never has to aim. The live region is on the page, so the digits stay silent here. */
export function UmpireSideColumn({ name, points, disabled, onTap }: UmpireSideColumnProps) {
  return (
    <button type="button" className={styles.side} disabled={disabled} onClick={onTap} aria-label={`Cộng 1 điểm cho ${name}`}>
      <span className={styles.sideName}>{name}</span>
      <span className={styles.points} aria-hidden="true">
        {points ?? '–'}
      </span>
      <span className={styles.plus} aria-hidden="true">
        +1
      </span>
    </button>
  );
}
