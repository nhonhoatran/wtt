import { z } from 'zod';
import { defineAppSetting } from './app-setting-definition.js';

/** Admin interface switches. Off by default: a deploy changes nothing until an admin turns it on. */
export const adminUiSettings = {
  adminEnglishEnabled: defineAppSetting({
    key: 'admin.englishEnabled',
    group: 'adminUi',
    label: 'Cho chọn tiếng Anh ở trang quản trị',
    description: 'Bật thì menu tài khoản có mục English để từng người đổi giao diện quản trị sang tiếng Anh (nhớ trên trình duyệt đó). Màn chưa dịch vẫn hiện tiếng Việt. Tắt thì mọi người về tiếng Việt ở lần tải trang kế tiếp.',
    schema: z.boolean(),
    defaultValue: false,
    editor: { kind: 'boolean' },
  }),
} as const;
