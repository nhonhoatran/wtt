import { targetKey, type RevealBall, type RevealPlan } from './draw-reveal-plan.ts';

/** Keeps a step (for example from `?step=`) inside 0..total; anything that is not a number counts as 0. */
export function clampStep(plan: RevealPlan, step: number): number {
  if (!Number.isFinite(step)) return 0;
  return Math.min(Math.max(Math.trunc(step), 0), plan.steps.length);
}

/** Parses the `step` query value; missing or malformed = 0. */
export const parseStep = (plan: RevealPlan, raw: string | null): number => clampStep(plan, raw === null || raw.trim() === '' ? 0 : Number(raw));

/** Balls already placed after `step` steps, by board slot. */
export function revealedUpTo(plan: RevealPlan, step: number): Map<string, RevealBall> {
  const placed = new Map<string, RevealBall>();
  for (const ball of plan.steps.slice(0, clampStep(plan, step))) placed.set(targetKey(ball.target), ball);
  return placed;
}

/** The pot the stage shows: the one of the ball just placed, or the next pot once that one is empty; the first pot before anything is drawn. */
export function potIndexAt(plan: RevealPlan, step: number): number {
  const at = clampStep(plan, step);
  if (at === 0) return 0;
  return plan.steps[at]?.pot ?? plan.steps[at - 1]?.pot ?? 0;
}

/** Step after the last ball of the pot the next ball belongs to ("Hiện hết nhóm này"); the total when everything is shown. */
export function endOfPot(plan: RevealPlan, step: number): number {
  const at = clampStep(plan, step);
  const next = plan.steps[at];
  if (!next) return plan.steps.length;
  let end = at;
  while (plan.steps[end]?.pot === next.pot) end += 1;
  return end;
}

/** Balls of a pot not yet drawn after `step` steps. */
export const remainingInPot = (plan: RevealPlan, potIndex: number, step: number): RevealBall[] =>
  plan.steps.slice(clampStep(plan, step)).filter((ball) => ball.pot === potIndex);
