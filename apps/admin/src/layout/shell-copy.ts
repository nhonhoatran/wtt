import { defineCopy } from '../i18n/define-copy.ts';
import { ROLE_LABELS, SHELL_LABELS } from './menu-groups.ts';
import { ROLE_LABELS_EN, SHELL_LABELS_EN } from './menu-labels-en.ts';

/** Texts of the admin frame: header, sider, drawer, offline banner, breadcrumb roots. */
export const SHELL_COPY = defineCopy({
  vi: {
    ...SHELL_LABELS,
    tagline: 'Quản trị giải đấu',
    roles: ROLE_LABELS as Readonly<Record<string, string>>,
    openMenu: 'Mở menu',
    drawerLabel: 'Menu quản trị',
    account: (name: string) => `Tài khoản ${name}`,
    changePassword: 'Đổi mật khẩu',
    signOut: 'Đăng xuất',
    offlineTitle: 'Mất kết nối',
    offlineText: 'Kiểm tra mạng rồi thử lại.',
  },
  en: {
    ...SHELL_LABELS_EN,
    tagline: 'Tournament admin',
    roles: ROLE_LABELS_EN as Readonly<Record<string, string>>,
    openMenu: 'Open menu',
    drawerLabel: 'Admin menu',
    account: (name: string) => `Account ${name}`,
    changePassword: 'Change password',
    signOut: 'Sign out',
    offlineTitle: 'Offline',
    offlineText: 'Check your connection and try again.',
  },
});
