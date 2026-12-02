import { describeRoundCode } from '@kamito/competition-engine';

interface MatchPlace {
  drawKind: 'MAIN' | 'QUALIFYING' | 'GROUP';
  roundCode: string;
}

/** The winner moves on only when a later match takes them: not in groups, not in the final or the third-place match. */
export function feedsLaterMatch({ drawKind, roundCode }: MatchPlace): boolean {
  if (drawKind === 'GROUP') return false;
  const kind = describeRoundCode(roundCode)?.kind;
  return kind !== 'F' && kind !== 'THIRD_PLACE';
}

/** Sticky footer line of the score drawer. */
export const resultNoticeText = (match: MatchPlace): string =>
  `Sau khi xác nhận, kết quả hiện trên trang giải${feedsLaterMatch(match) ? ' và người thắng được đưa vào vòng sau' : ''}.`;

/** Tail of the confirm dialog. */
export const confirmResultText = (match: MatchPlace): string =>
  `Kết quả sẽ hiện trên trang giải${feedsLaterMatch(match) ? ' và người thắng vào vòng sau' : ''}.`;
