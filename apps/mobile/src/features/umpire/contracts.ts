import type { PermissionKey, UserRoleName } from '@kamito/shared';

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  role: UserRoleName;
  mustChangePassword: boolean;
  permissions: PermissionKey[];
}
export interface StaffSession { token: string; user: StaffUser }
export interface StaffSide { id: string; displayName: string }
export interface StaffMatch {
  id: string;
  matchNo: number;
  eventId: string;
  eventName?: string;
  eventTimezone?: string;
  subEventName: string;
  status: 'SCHEDULED' | 'LIVE' | 'OFFICIAL';
  isTie: boolean;
  ready: boolean;
  canEnter: boolean;
  version: number;
  side1: StaffSide | null;
  side2: StaffSide | null;
  games1: number | null;
  games2: number | null;
  tableName: string | null;
  scheduledAt: string | null;
  finishedAt: string | null;
  resultType: string | null;
}
export interface StaffMatchDetail extends StaffMatch {
  games: { number: number; score1: number; score2: number }[];
  format: { name?: string; bestOf: number; pointsPerGame: number; winBy: number } | null;
}
export interface AssignedPage { data: StaffMatch[]; total: number; page: number; pageSize: number }
