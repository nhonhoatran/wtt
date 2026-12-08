import { publicSiteDisplaySettings, tournamentSettings, type DrawRevealOptions } from '@kamito/shared';
import type { PrismaService } from '../prisma/prisma.service.js';
import { loadSiteLogo } from '../public-events/site-logo.js';
import type { AppSettingsService } from '../settings/app-settings.service.js';

/** The switch and the stage options for the draw views: one settings read, plus one media read only when the logo is wanted. */
export async function loadDrawRevealOptions(prisma: PrismaService, settings: AppSettingsService, env: { MEDIA_PUBLIC_BASE_URL?: string }): Promise<{ revealScreen: boolean; revealOptions: DrawRevealOptions }> {
  const [revealScreen, theme, showLogo, logoMediaId, logoStyle] = await settings.getMany([
    tournamentSettings.drawRevealScreen,
    tournamentSettings.drawRevealTheme,
    tournamentSettings.drawRevealShowLogo,
    publicSiteDisplaySettings.logoMediaId,
    publicSiteDisplaySettings.logoStyle,
  ]);
  const image = showLogo ? await loadSiteLogo(prisma, env, logoMediaId) : null;
  return { revealScreen, revealOptions: { theme, showLogo, logo: image ? { url: image.url, width: image.width, height: image.height } : null, logoStyle } };
}
