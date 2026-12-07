import { defineNumberSetting } from './app-setting-definition.js';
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
} as const;
