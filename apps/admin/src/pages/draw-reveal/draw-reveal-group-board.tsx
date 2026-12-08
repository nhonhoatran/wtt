import type { RevealBall, RevealBoard } from './draw-reveal-plan';
import styles from './draw-reveal-board.module.css';

interface BoardProps {
  board: Extract<RevealBoard, { kind: 'groups' }>;
  placed: Map<string, RevealBall>;
  /** The ball placed last; its cell pulses. */
  latest: RevealBall | undefined;
}

/** Cards A..N with rows 1..size; a row stays a dash until its ball is drawn. */
export function DrawRevealGroupBoard({ board, placed, latest }: BoardProps) {
  return (
    <div className={styles.board}>
      {board.groups.map((group) => (
        <section key={group.code} className={styles.card} aria-label={`Bảng ${group.code}`}>
          <h3 className={styles.cardTitle}>Bảng {group.code}</h3>
          <ol className={styles.slots}>
            {Array.from({ length: group.rows }, (_, index) => {
              const row = index + 1;
              const key = `g:${group.code}:${row}`;
              const ball = placed.get(key);
              return (
                <li key={key} className={styles.slot} data-slot={key} data-new={ball && ball === latest ? '' : undefined}>
                  <span className={styles.slotNo}>{row}</span>
                  {ball ? (
                    <span>
                      {ball.seed != null && <span className={styles.seed}>[{ball.seed}] </span>}
                      <strong>{ball.name}</strong>
                      <span className={styles.slotSub}>{ball.subLine}</span>
                    </span>
                  ) : (
                    <span className={styles.empty}>—</span>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
