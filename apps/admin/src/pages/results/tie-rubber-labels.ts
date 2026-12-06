import { sideSlots, TEAM_TIE_FORMATS, type RubberView, type TieView } from '@kamito/shared';
import { MATCH_STATUS_COLORS, MATCH_STATUS_LABELS, type MatchDetail } from './match-types.ts';

type RubberState = RubberView['state'];

/** The free doubles pair (any two members) is named D1/D2 in the presets. */
const FREE_PAIR_SLOTS = new Set(['D1', 'D2']);
const isFreePair = (slots: readonly string[]) => slots.some((slot) => FREE_PAIR_SLOTS.has(slot));
const FREE_PAIR_LABEL = 'Đôi';
const ORDER_BLANK = '____';
const EMPTY_PLAYERS = '—';

/** Rubber states as the match status words; a rubber left unplayed once the tie is decided is "Không thi đấu". */
export const RUBBER_STATE_LABELS: Record<RubberState, string> = { ...MATCH_STATUS_LABELS, NOT_PLAYED: 'Không thi đấu' };
export const RUBBER_STATE_COLORS: Record<RubberState, string | undefined> = { ...MATCH_STATUS_COLORS, NOT_PLAYED: undefined };

/** A line-up slot as people say it: the letter, or "Đôi 1" / "Đôi 2" for the free pair. */
export const slotTitle = (slot: string): string => (FREE_PAIR_SLOTS.has(slot) ? `${FREE_PAIR_LABEL} ${slot.slice(1)}` : slot);

/** "A – X", "BC – YZ", or "Đôi" for the free pair (as the printed sheet writes it). */
export const rubberOrderText = (rubber: Pick<RubberView, 'side1Slots' | 'side2Slots'>): string =>
  isFreePair(rubber.side1Slots) ? FREE_PAIR_LABEL : `${rubber.side1Slots.join('')} – ${rubber.side2Slots.join('')}`;

export const rubberPlayersText = (players: RubberView['side1Players']): string => (players.length ? players.map((player) => player.name).join(' / ') : EMPTY_PLAYERS);

const singlesSlots = (slots: readonly string[]) => slots.filter((slot) => !FREE_PAIR_SLOTS.has(slot));

/** Both sides have a player in every singles slot of the preset; until then no rubber can be scored. */
export function lineupsReady(tie: Pick<TieView, 'format' | 'lineup'> & Partial<Pick<TieView, 'abcSide'>>): boolean {
  const preset = TEAM_TIE_FORMATS[tie.format];
  const abcSide = tie.abcSide ?? 1;
  return singlesSlots(sideSlots(preset, 1, abcSide)).every((slot) => tie.lineup.side1[slot]) && singlesSlots(sideSlots(preset, 2, abcSide)).every((slot) => tie.lineup.side2[slot]);
}

/**
 * Rubbers are scored in order: the next one or a live one. An official rubber of a tie still open (after a reopen, or a
 * correction) is re-confirmed only with the amend right, as the API asks.
 */
export function canEnterRubber(rubber: Pick<RubberView, 'number' | 'state' | 'side1Players' | 'side2Players'>, tie: Pick<TieView, 'nextRubber'>, canAmend: boolean): boolean {
  // A free-doubles rubber has no players until both pairs are picked; the API refuses it (LINEUP_MISSING).
  if (rubber.side1Players.length === 0 || rubber.side2Players.length === 0) return false;
  if (rubber.state === 'LIVE' || rubber.number === tie.nextRubber) return true;
  return rubber.state === 'OFFICIAL' && canAmend;
}

/** The next rubber, when its players are not all picked yet (a free pair left blank); null otherwise. */
export function nextRubberWithoutPlayers(tie: Pick<TieView, 'nextRubber' | 'rubbers'>): number | null {
  const next = tie.rubbers.find((rubber) => rubber.number === tie.nextRubber);
  return next && (next.side1Players.length === 0 || next.side2Players.length === 0) ? next.number : null;
}

/** The rubbers hold a majority; on a tie that is not OFFICIAL (reopened) it closes again only by re-confirming a rubber. */
export const rubbersDecided = (tie: Pick<TieView, 'majority' | 'score1' | 'score2'>): boolean => tie.score1 >= tie.majority || tie.score2 >= tie.majority;

/** Success text of a rubber confirm; the deciding one names the team match score. */
export const rubberConfirmText = (number: number, detail: Pick<MatchDetail, 'status'> & { tie?: Pick<TieView, 'score1' | 'score2'> | null }): string =>
  detail.status === 'OFFICIAL' && detail.tie ? `Đã chốt trận đồng đội ${detail.tie.score1}–${detail.tie.score2}` : `Đã chốt trận ${number}`;

/** Printed line where the desk writes each side's order: letters from the sheet's rubber labels, plus the free pair. */
export function tieOrderLine(rubbers: readonly { label: string }[]): string {
  const letters: [Set<string>, Set<string>] = [new Set(), new Set()];
  for (const { label } of rubbers) {
    if (label === FREE_PAIR_LABEL) continue;
    label.split(' – ').forEach((part, side) => [...part].forEach((letter) => letters[side]?.add(letter)));
  }
  const pair = rubbers.some(({ label }) => label === FREE_PAIR_LABEL) ? ` ${FREE_PAIR_LABEL} ${ORDER_BLANK} ${ORDER_BLANK}` : '';
  const side = (set: Set<string>) => [...set].sort().map((letter) => `${letter} ${ORDER_BLANK}`).join(' ') + pair;
  return `Thứ tự thi đấu: ${side(letters[0])} / ${side(letters[1])}`;
}
