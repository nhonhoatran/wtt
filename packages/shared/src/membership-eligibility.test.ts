import { describe, expect, it } from 'vitest';
import { membershipIssues } from './membership-eligibility.js';

const players = [
  { id: 'a', fullName: 'Nguyễn Văn A' },
  { id: 'b', fullName: 'Trần Thị B' },
];

describe('membershipIssues', () => {
  it('flags every player without a valid membership, naming the year', () => {
    const issues = membershipIssues(players, new Set(), 2027);
    expect(issues.map((issue) => issue.playerId)).toEqual(['a', 'b']);
    expect(issues[0]).toMatchObject({ code: 'MEMBERSHIP_REQUIRED', overridable: false });
    expect(issues[0]!.message).toBe('Nguyễn Văn A chưa có hội viên năm 2027 (chưa đóng phí hoặc chưa được miễn)');
  });

  it('flags only the missing partner of a pair', () => {
    expect(membershipIssues(players, new Set(['a']), 2026).map((issue) => issue.playerId)).toEqual(['b']);
  });

  it('returns nothing when everyone is valid', () => {
    expect(membershipIssues(players, new Set(['a', 'b']), 2026)).toEqual([]);
  });

  it('treats a not-yet-created player as having no membership', () => {
    expect(membershipIssues([{ id: 'new:k1', fullName: 'Mới' }], new Set(['a']), 2026)).toHaveLength(1);
  });
});
