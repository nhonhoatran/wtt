import { matchScopeOf, type UserRoleName } from '@kamito/shared';
import { useGetIdentity } from '@refinedev/core';
import { Alert } from 'antd';
import type { CurrentUser } from '../../providers/current-user';
import type { MatchDetail } from './match-types';

/** Role of the signed-in user; undefined until the identity has loaded. */
export const useMyRole = (): UserRoleName | undefined => useGetIdentity<CurrentUser>().data?.role;

/** True for roles that only enter the matches they umpire. */
export function useAssignedOnly(): boolean {
  const role = useMyRole();
  return role !== undefined && matchScopeOf(role) === 'assigned';
}

/** Umpires only own the matches they umpire; the API says which per match (`canEnter`), and anything but `true` reads as foreign. */
export function useForeignMatch(detail: Pick<MatchDetail, 'canEnter'>): boolean {
  return useAssignedOnly() && detail.canEnter !== true;
}

/** Shown on a playable match that belongs to another umpire (or to nobody). */
export function ForeignMatchAlert({ umpireName }: { umpireName: string | null }) {
  const text = umpireName ? `Trận này do ${umpireName} làm trọng tài; bạn chỉ xem được.` : 'Trận này chưa được phân cho bạn; bạn chỉ xem được.';
  return <Alert type="info" showIcon message={text} />;
}
