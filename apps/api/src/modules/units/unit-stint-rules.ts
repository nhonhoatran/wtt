/** Pure date rules of the player unit history. Dates are YYYY-MM-DD strings, which sort like dates. */
export interface StintSpan {
  id: string;
  fromDate: string;
  toDate: string | null;
}

/** Two stints overlap when each starts on or before the other ends; an open stint never ends. */
export function stintsOverlap(a: { fromDate: string; toDate: string | null }, b: { fromDate: string; toDate: string | null }): boolean {
  return (b.toDate === null || a.fromDate <= b.toDate) && (a.toDate === null || b.fromDate <= a.toDate);
}

/** The day before `date` (the open stint ends there when a transfer starts on `date`). */
export function dayBefore(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

export type TransferPlan = { ok: true; closeOpenId: string | null; closeAt: string | null } | { ok: false };

/** A transfer starting on `fromDate` closes the open stint the day before; it must start after the open stint and clear every closed one. */
export function planTransfer(stints: readonly StintSpan[], fromDate: string): TransferPlan {
  const open = stints.find((stint) => stint.toDate === null) ?? null;
  if (open && fromDate <= open.fromDate) return { ok: false };
  const closed = stints.filter((stint) => stint.toDate !== null);
  if (closed.some((stint) => stintsOverlap({ fromDate, toDate: null }, stint))) return { ok: false };
  return open ? { ok: true, closeOpenId: open.id, closeAt: dayBefore(fromDate) } : { ok: true, closeOpenId: null, closeAt: null };
}

/** True when `candidate` clashes with any other stint of the same player. */
export function clashesWithOthers(stints: readonly StintSpan[], candidate: StintSpan): boolean {
  return stints.some((stint) => stint.id !== candidate.id && stintsOverlap(candidate, stint));
}
