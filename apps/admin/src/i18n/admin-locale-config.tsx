import { antdTheme } from '@kamito/ui-tokens/antd-theme';
import { ConfigProvider } from 'antd';
import enUS from 'antd/es/locale/en_US';
import viVN from 'antd/es/locale/vi_VN';
import type { ReactNode } from 'react';
import { useAdminLocale } from './admin-locale-store.ts';

/** antd's own texts (pagination, date pickers, Popconfirm buttons) follow the admin language. */
export function AdminLocaleConfig({ children }: { children: ReactNode }) {
  const locale = useAdminLocale();
  return (
    <ConfigProvider theme={antdTheme} locale={locale === 'en' ? enUS : viVN}>
      {children}
    </ConfigProvider>
  );
}
