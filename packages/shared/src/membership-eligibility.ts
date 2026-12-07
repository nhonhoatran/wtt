import type { EligibilityIssue, EligibilityPlayer } from './entry-eligibility.js';

/** Ids of people that have no Player row yet (import rows, a typed partner): `new:<key>`. */
export const isNewPlayerId = (id: string): boolean => id.startsWith('new:');

/**
 * Entry gate (D3, switch `membership.requiredForEntry`): one non-overridable issue per player
 * without a PAID/WAIVED membership for the year. Pure: the caller loads `validIds`.
 * Someone without a profile yet (`new:` id, or listed in `unprofiled`) cannot hold a membership, so
 * the message says to create the profile first instead of suggesting to pay or waive.
 */
export function membershipIssues(
  players: Pick<EligibilityPlayer, 'id' | 'fullName'>[],
  validIds: ReadonlySet<string>,
  year: number,
  unprofiled: ReadonlySet<string> = new Set(),
): EligibilityIssue[] {
  return players
    .filter((player) => !validIds.has(player.id))
    .map((player) => ({
      code: 'MEMBERSHIP_REQUIRED' as const,
      playerId: player.id,
      year,
      message:
        isNewPlayerId(player.id) || unprofiled.has(player.id)
          ? `${player.fullName} chưa có hồ sơ VĐV nên chưa có hội viên năm ${year} — tạo hồ sơ, ghi nhận hội viên rồi đăng ký lại`
          : `${player.fullName} chưa có hội viên năm ${year} (chưa đóng phí hoặc chưa được miễn)`,
      overridable: false,
    }));
}
