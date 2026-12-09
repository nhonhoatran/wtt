import { onlineManager } from '@tanstack/react-query';
import { Alert, theme } from 'antd';
import { useSyncExternalStore } from 'react';
import { useCopy } from '../i18n/define-copy';
import { SHELL_COPY } from './shell-copy';
import { hasNetworkFailure, subscribeNetworkFailure } from '../api/http-client';

const subscribe = (listener: () => void): (() => void) => {
  const stopOnline = onlineManager.subscribe(listener);
  const stopFailure = subscribeNetworkFailure(listener);
  return () => {
    stopOnline();
    stopFailure();
  };
};

// Offline = the browser says so, or the last request never reached the server (venue Wi-Fi often reports online while dead).
const isOffline = (): boolean => !onlineManager.isOnline() || hasNetworkFailure();

/** Shown at the top of every shell page while the connection is down; gone as soon as a request gets any answer. */
export function OfflineBanner() {
  const { token } = theme.useToken();
  const t = useCopy(SHELL_COPY);
  const offline = useSyncExternalStore(subscribe, isOffline);
  if (!offline) return null;
  return <Alert type="warning" showIcon message={t.offlineTitle} description={t.offlineText} style={{ marginBottom: token.margin }} />;
}
