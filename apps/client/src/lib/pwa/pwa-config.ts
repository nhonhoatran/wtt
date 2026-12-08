import { appSettingRegistry } from '@kamito/shared';
import { getSiteConfig } from '../public-data';

/**
 * `unknown` = the API could not answer. Callers must do nothing then: treating it as `off`
 * would unregister every installed worker during an API hiccup.
 */
export type PwaState = { state: 'on' | 'off'; shortName: string; siteName: { vi: string; en: string } } | { state: 'unknown' };

export async function getPwaState(loadConfig: typeof getSiteConfig = getSiteConfig): Promise<PwaState> {
  const config = await loadConfig().catch(() => null);
  if (!config?.pwa) return { state: 'unknown' };
  return {
    state: config.pwa.enabled ? 'on' : 'off',
    shortName: config.pwa.shortName,
    siteName: config.siteName ?? appSettingRegistry.siteName.defaultValue,
  };
}
