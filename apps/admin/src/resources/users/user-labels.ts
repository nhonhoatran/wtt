import { USER_ROLES } from '@kamito/shared';
import { ROLE_LABELS } from '../../layout/menu-groups';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  role: (typeof USER_ROLES)[number];
  isActive: boolean;
  mustChangePassword: boolean;
  tempPasswordExpiresAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export const ROLE_OPTIONS = USER_ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }));

/** One sentence per role for the create form's help text: role, colon, what it may do. */
export const ROLE_DESCRIPTIONS: Record<UserRecord['role'], string> = {
  ADMIN: 'Quản trị: toàn quyền quản lý giải, tài khoản và cài đặt.',
  RESULTS_OPERATOR: 'Nhập kết quả: chỉ nhập, chốt và sửa tỷ số; xem giải và vận động viên.',
  UMPIRE: 'Trọng tài: nhập và chốt tỷ số các trận được phân; xem giải.',
  CHIEF_REFEREE: 'Tổng trọng tài: như Nhập kết quả, thêm mở lại tỷ số và phân trọng tài.',
};

export const STATUS_OPTIONS = [
  { value: 'true', label: 'Đang hoạt động' },
  { value: 'false', label: 'Đã khóa' },
];
