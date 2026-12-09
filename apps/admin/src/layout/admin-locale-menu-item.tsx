import type { MenuProps } from 'antd';
import { setAdminLocale, type AdminLocale } from '../i18n/admin-locale-store';

type MenuEntry = NonNullable<MenuProps['items']>[number];

// Each name is written in its own language (as the public site does), so a reader can find it whatever language is on.
const TARGET_LABEL: Record<AdminLocale, string> = { vi: 'Tiếng Việt', en: 'English' };

/** Account-menu entry that switches to the other language: it names the language it switches to. */
export function adminLocaleMenuItem(current: AdminLocale): MenuEntry {
  const target: AdminLocale = current === 'vi' ? 'en' : 'vi';
  return {
    key: 'locale',
    label: <span lang={target}>{TARGET_LABEL[target]}</span>,
    onClick: () => setAdminLocale(target),
  };
}
