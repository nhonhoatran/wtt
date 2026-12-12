import * as SecureStore from 'expo-secure-store';
import { SITE_URL } from '../../lib/api';

// SecureStore keys permit letters, numbers, '.', '-' and '_'. Scope sessions by server.
const key = `vttf.staff.${encodeURIComponent(SITE_URL ?? '').replace(/%/g, '_')}`;
export const tokenStore = {
  read: () => SecureStore.getItemAsync(key),
  write: (token: string) => SecureStore.setItemAsync(key, token, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  clear: () => SecureStore.deleteItemAsync(key),
};
