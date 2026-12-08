import { z } from 'zod';
import { defineAppSetting, defineNumberSetting } from './app-setting-definition.js';

/** Worker job that closes registrations and new-profile claims nobody ever decided (phase 39 retention). */
export const PENDING_RETENTION_JOB = 'pending-registration-retention';

export const PENDING_PURGE_MODES = ['off', 'dry-run', 'apply'] as const;
export type PendingPurgeMode = (typeof PENDING_PURGE_MODES)[number];

/** Ships switched off: the owner picks the duration and reads one dry run before turning it on. */
export const dataRetentionSettings = {
  pendingPurgeMode: defineAppSetting({
    key: 'dataRetention.pendingPurge.mode',
    group: 'publicAccounts',
    label: 'Tự đóng đăng ký và hồ sơ chờ quá hạn',
    description:
      'Đăng ký chưa duyệt của giải đã kết thúc và hồ sơ VĐV mới chưa duyệt quá số ngày bên dưới sẽ được đóng, xóa ngày sinh và giới tính. Không gửi email. Chỉ áp dụng cho đăng ký miễn phí: đăng ký có lệ phí (đã đóng tiền hoặc gửi biên lai) không bị đụng tới. Chạy thử trước khi bật.',
    schema: z.enum(PENDING_PURGE_MODES),
    defaultValue: 'off' as PendingPurgeMode,
    editor: {
      kind: 'choice',
      options: [
        { value: 'off', label: 'Tắt' },
        { value: 'dry-run', label: 'Chạy thử (chỉ đếm, không sửa)' },
        { value: 'apply', label: 'Bật (đóng hồ sơ quá hạn)' },
      ],
    },
  }),
  pendingPurgeDays: defineNumberSetting({
    key: 'dataRetention.pendingPurge.days',
    group: 'publicAccounts',
    label: 'Số ngày giữ hồ sơ chờ',
    description: 'Đăng ký: tính từ ngày kết thúc giải. Hồ sơ VĐV mới: tính từ ngày gửi.',
    unit: 'ngày',
    min: 30,
    max: 3650,
    defaultValue: 365,
  }),
} as const;
