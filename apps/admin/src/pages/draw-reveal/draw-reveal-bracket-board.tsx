import type { DrawKind } from '../event-hub/draw-types';
import type { FixedSlot, RevealBall, RevealBoard } from './draw-reveal-plan';
import styles from './draw-reveal-board.module.css';

interface BoardProps {
  board: Extract<RevealBoard, { kind: 'bracket' }>;
  fixed: FixedSlot[];
  kind: DrawKind;
  placed: Map<string, RevealBall>;
  latest: RevealBall | undefined;
}

/** MAIN: each section in two halves (1..S/2, S/2+1..S); QUALIFYING: one block per section. BYE and waiting slots are labelled from the start. */
export function DrawRevealBracketBoard({ board, fixed, kind, placed, latest }: BoardProps) {
  const fixedBy = new Map(fixed.map((slot) => [`s:${slot.section}:${slot.position}`, slot]));
  const blocks = board.sections.flatMap(({ section, positions }) => {
    const heading = board.sections.length > 1 || kind === 'QUALIFYING' ? `Nhánh ${section}` : '';
    if (kind !== 'MAIN' || positions.length < 4) return [{ id: section, title: heading, section, positions }];
    const half = positions.length / 2;
    return [positions.slice(0, half), positions.slice(half)].map((part, index) => ({
      id: `${section}-${index}`,
      title: `${heading ? `${heading} · ` : ''}Vị trí ${part[0]}–${part.at(-1)}`,
      section,
      positions: part,
    }));
  });
  return (
    <div className={styles.board}>
      {blocks.map((block) => (
        <section key={block.id} className={styles.card} aria-label={block.title || 'Nhánh đấu'}>
          {block.title && <h3 className={styles.cardTitle}>{block.title}</h3>}
          <ol className={styles.slots}>
            {block.positions.map((position) => {
              const key = `s:${block.section}:${position}`;
              const ball = placed.get(key);
              const slot = fixedBy.get(key);
              return (
                <li key={key} className={styles.slot} data-slot={key} data-new={ball && ball === latest ? '' : undefined}>
                  <span className={styles.slotNo}>{position}</span>
                  {ball ? (
                    <span>
                      {ball.seed != null && <span className={styles.seed}>[{ball.seed}] </span>}
                      <strong>{ball.name}</strong>
                      <span className={styles.slotSub}>{ball.subLine}</span>
                    </span>
                  ) : slot?.seated ? (
                    <span>
                      {slot.seated.seed != null && <span className={styles.seed}>[{slot.seated.seed}] </span>}
                      <strong>{slot.seated.name}</strong>
                      <span className={styles.slotSub}>{slot.label}</span>
                    </span>
                  ) : slot ? (
                    <span className={styles.fixed}>{slot.label}</span>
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
