import { Tag, Typography } from 'antd';
import { targetText, type RevealBall, type RevealPlan } from './draw-reveal-plan';
import { potIndexAt, remainingInPot } from './draw-reveal-progress';
import styles from './draw-reveal.module.css';

/** Above this many balls left in the pot only the count is shown. */
const LIST_LIMIT = 32;

interface DrawRevealStageProps {
  plan: RevealPlan;
  step: number;
}

/** Left side: the pot being drawn, the balls still in it and the ball that was just drawn. */
export function DrawRevealStage({ plan, step }: DrawRevealStageProps) {
  const potIndex = potIndexAt(plan, step);
  const pot = plan.pots[potIndex];
  const current: RevealBall | undefined = step > 0 ? plan.steps[step - 1] : undefined;
  const left = remainingInPot(plan, potIndex, step);
  const leftIds = new Set(left.map((ball) => ball.entryId));
  const done = step >= plan.steps.length;
  return (
    <section className={styles.stage} aria-label="Sân khấu bốc thăm">
      {pot && (
        <>
          <h2 className={styles.potTitle}>{pot.title}</h2>
          <Typography.Text className={styles.muted}>
            {done ? `Đã công bố xong ${plan.steps.length} VĐV` : `Còn ${left.length}/${pot.balls.length} VĐV trong nhóm này`}
          </Typography.Text>
          {pot.balls.length <= LIST_LIMIT && (
            <ul className={styles.potBalls} aria-label="Các VĐV của nhóm bốc">
              {pot.balls.map((ball) => (
                <li key={ball.entryId} className={leftIds.has(ball.entryId) ? undefined : styles.drawn}>
                  {ball.name}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {current ? (
        <div className={styles.ball} key={step} aria-hidden="true" data-testid="current-ball">
          <span className={styles.ballName}>{current.name}</span>
          <span className={styles.ballSub}>{current.subLine}</span>
          <span className={styles.ballTarget}>{targetText(current.target)}</span>
          <span>
            {current.seed != null && <Tag color="blue">Hạt giống {current.seed}</Tag>}
            {current.pinned && <Tag>Đã ghim</Tag>}
          </span>
        </div>
      ) : (
        <Typography.Paragraph className={styles.muted}>Kết quả đã được hệ thống bốc khi bấm Bốc thăm, màn hình công bố lần lượt.</Typography.Paragraph>
      )}
    </section>
  );
}
