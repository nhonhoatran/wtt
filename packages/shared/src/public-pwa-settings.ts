import { z } from 'zod';
import { defineAppSetting } from './app-setting-definition.js';

export const PWA_SHORT_NAME_MAX = 12;

/** Installable public site (PWA). Off by default: a deploy changes nothing until ops turns it on. */
export const publicPwaSettings = {
  pwaEnabled: defineAppSetting({
    key: 'site.pwa.enabled',
    group: 'display',
    label: 'Cho cài site như ứng dụng (PWA)',
    description: 'Bật thì người xem thêm được site ra màn hình chính điện thoại và mở như ứng dụng; khi mất mạng sẽ thấy trang báo ngoại tuyến. Tắt thì lần mở trang kế tiếp sẽ gỡ phần đã cài.',
    schema: z.boolean(),
    defaultValue: false,
    editor: { kind: 'boolean' },
  }),
  pwaShortName: defineAppSetting({
    key: 'site.pwa.shortName',
    group: 'display',
    label: 'Tên ngắn dưới biểu tượng ứng dụng',
    description: 'Tối đa 12 ký tự. Để trống thì dùng tên site.',
    schema: z.string().trim().max(PWA_SHORT_NAME_MAX),
    defaultValue: '',
    editor: { kind: 'text', maxLength: PWA_SHORT_NAME_MAX, optional: true },
  }),
} as const;
