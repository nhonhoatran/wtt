import { z } from 'zod';
import { defineAppSetting, defineNumberSetting } from './app-setting-definition.js';
import { ENTRY_FEE_MAX_VND } from './registration-payment.js';

export const membershipSettings = {
  membershipFeeVnd: defineNumberSetting({
    key: 'membership.feeVnd',
    group: 'membership',
    label: 'Hội phí năm',
    description: 'Số tiền hội viên đóng mỗi năm. Để 0 thì người dùng chưa thấy mã chuyển khoản hội phí; BTC vẫn ghi nhận thủ công được.',
    unit: 'đồng',
    min: 0,
    max: ENTRY_FEE_MAX_VND,
    defaultValue: 0,
  }),
  membershipRequiredForEntry: defineAppSetting({
    key: 'membership.requiredForEntry',
    group: 'membership',
    label: 'Bắt buộc hội viên khi đăng ký dự giải',
    description:
      'Bật: mọi VĐV trong đăng ký (đơn, cả hai VĐV đôi, mọi thành viên đội) phải có hội viên năm của ngày khai mạc ở trạng thái Đã đóng hoặc Miễn. Áp cho nhập tay, import Excel, đăng ký trực tuyến và thêm thành viên đội. Đăng ký đã có không bị kiểm lại. VĐV chưa có hồ sơ (VĐV mới trong file import, bạn đánh đôi nhập tay khi duyệt) chưa thể có hội viên: tạo hồ sơ và ghi nhận hội viên trước, rồi đăng ký hoặc liên kết hồ sơ.',
    schema: z.boolean(),
    defaultValue: false,
    editor: { kind: 'boolean' },
  }),
} as const;
