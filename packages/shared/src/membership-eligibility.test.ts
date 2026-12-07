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

  it('says to create the profile first for someone without a profile', () => {
    const [byPrefix] = membershipIssues([{ id: 'new:k1', fullName: 'Mới' }], new Set(), 2026);
    expect(byPrefix!.message).toBe('Mới chưa có hồ sơ VĐV nên chưa có hội viên năm 2026 — tạo hồ sơ, ghi nhận hội viên rồi đăng ký lại');
    const [byId] = membershipIssues([{ id: 'p1', fullName: 'Vừa tạo' }], new Set(), 2026, new Set(['p1']));
    expect(byId!.message).toContain('chưa có hồ sơ VĐV');
  });

  it('carries the year on the issue', () => {
    expect(membershipIssues(players, new Set(), 2027)[0]!.year).toBe(2027);
  });
});
