import type { EligibilityIssue, EligibilityPlayer } from './entry-eligibility.js';

/**
 * Entry gate (D3, switch `membership.requiredForEntry`): one non-overridable issue per player
 * without a PAID/WAIVED membership for the year. Pure: the caller loads `validIds`.
 */
export function membershipIssues(
  players: Pick<EligibilityPlayer, 'id' | 'fullName'>[],
  validIds: ReadonlySet<string>,
  year: number,
): EligibilityIssue[] {
  return players
    .filter((player) => !validIds.has(player.id))
    .map((player) => ({
      code: 'MEMBERSHIP_REQUIRED' as const,
      playerId: player.id,
      message: `${player.fullName} chưa có hội viên năm ${year} (chưa đóng phí hoặc chưa được miễn)`,
      overridable: false,
    }));
}
