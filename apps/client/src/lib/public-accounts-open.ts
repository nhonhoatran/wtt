import { appSettingRegistry } from '@kamito/shared';
import { getSiteConfig } from './public-data';

/** Master switch `publicAccounts.enabled` via `/site`; the registry default (open) only while the API cannot answer. */
export async function arePublicAccountsOpen(): Promise<boolean> {
  const config = await getSiteConfig().catch(() => null);
  return config?.publicAccountsEnabled ?? appSettingRegistry.publicAccountsEnabled.defaultValue;
}
