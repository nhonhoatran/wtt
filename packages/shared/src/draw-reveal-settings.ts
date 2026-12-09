import { z } from 'zod';
import { defineAppSetting } from './app-setting-definition.js';
import type { SiteLogoStyle } from './public-site-display-settings.js';

export const DRAW_REVEAL_THEMES = ['light', 'dark'] as const;
export type DrawRevealTheme = (typeof DRAW_REVEAL_THEMES)[number];

/** Stage options sent with the admin draw views (`revealOptions`); the logo is the site logo as the public site serves it. */
export interface DrawRevealOptions {
  /** Theme the reveal page opens in; the presenter can still flip it on screen. */
  theme: DrawRevealTheme;
  showLogo: boolean;
  /** Uploaded site logo (`site.logoMediaId`), null when none or not READY; the page then falls back on `logoStyle`. */
  logo: { url: string; width: number; height: number } | null;
  logoStyle: SiteLogoStyle;
}

/** Spread into `tournamentSettings`: the draw reveal screen switch and its stage options. */
export const drawRevealSettings = {
  drawRevealScreen: defineAppSetting({
    key: 'draw.revealScreen.enabled',
    group: 'draw',
    label: 'Bật màn hình bốc thăm trực quan',
    description: 'Thêm nút "Bốc thăm trực quan" ở tab Bốc thăm: công bố lần lượt từng nhóm, từng VĐV của kết quả đã bốc, để chiếu lên màn hình lớn hoặc phát trực tiếp. Tắt thì ẩn nút.',
    schema: z.boolean(),
    defaultValue: false,
    editor: { kind: 'boolean' },
  }),
  drawRevealTheme: defineAppSetting({
    key: 'draw.revealScreen.theme',
    group: 'draw',
    label: 'Giao diện màn hình bốc thăm trực quan',
    description: 'Giao diện mở sẵn của màn hình bốc thăm trực quan: "Sáng" như hiện nay, "Tối" nền tối chữ sáng hợp phòng chiếu. Người điều khiển vẫn đổi được ngay trên màn hình (nút Sáng/Tối hoặc phím T) mà không đổi cài đặt này.',
    schema: z.enum(DRAW_REVEAL_THEMES),
    defaultValue: 'light' as DrawRevealTheme,
    editor: { kind: 'choice', options: [{ value: 'light', label: 'Sáng' }, { value: 'dark', label: 'Tối' }] },
  }),
  drawRevealShowLogo: defineAppSetting({
    key: 'draw.revealScreen.showLogo',
    group: 'draw',
    label: 'Hiện logo ở màn hình bốc thăm trực quan',
    description: 'Hiện logo của site (ảnh logo đã tải, nếu chưa có thì logo chữ hoặc tên site) ở đầu màn hình bốc thăm trực quan. Tắt thì ẩn.',
    schema: z.boolean(),
    defaultValue: true,
    editor: { kind: 'boolean' },
  }),
} as const;
