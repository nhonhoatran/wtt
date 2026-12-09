import { resolveSiteTheme, type SiteThemeName } from '@kamito/shared';
import { siteTokens } from '@kamito/ui-tokens';
import { getSiteConfig } from './public-data';

export const themeTokens = siteTokens;
export const themeAttribute = (theme?: string | null) => resolveSiteTheme(theme) === 'NATIONAL' ? 'national' : undefined;

/** Resolves old cached payloads and a temporarily unavailable API to CLASSIC. */
export async function getSiteTheme(loadConfig: typeof getSiteConfig = getSiteConfig): Promise<SiteThemeName> {
  const config = await loadConfig().catch(() => null);
  return resolveSiteTheme(config?.display?.theme);
}
