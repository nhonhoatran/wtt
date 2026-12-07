import type { GameScore } from '@kamito/competition-engine';
import styles from './umpire-scoring.module.css';

/** Finished games, in the order the columns are shown ("11–7 · 9–11"). */
export function UmpireGamesStrip({ games, swapped }: { games: readonly GameScore[]; swapped: boolean }) {
  return (
    <ol className={styles.strip} aria-label="Các ván đã xong">
      {games.map((game, index) => (
        <li key={index}>
          <span className={styles.srOnly}>Ván {index + 1}: </span>
          {swapped ? `${game.score2}–${game.score1}` : `${game.score1}–${game.score2}`}
        </li>
      ))}
    </ol>
  );
}
