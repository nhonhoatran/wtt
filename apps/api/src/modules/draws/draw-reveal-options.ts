import { publicSiteDisplaySettings, tournamentSettings, type DrawRevealTheme, type SiteLogoStyle } from '@kamito/shared';
import { mediaPublicBaseUrl } from '../media/media-dtos.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { toPublicImage } from '../public-events/public-event.serializer.js';
import type { AppSettingsService } from '../settings/app-settings.service.js';

/** The header logo is shown at most ~64 px tall; 320 px wide covers a wide logo at 2x. */
const LOGO_MIN_WIDTH = 320;

export interface DrawRevealOptions {
  /** Theme the reveal page opens in (`draw.revealScreen.theme`); the presenter can still flip it on screen. */
  theme: DrawRevealTheme;
  showLogo: boolean;
  /** Uploaded site logo (`site.logoMediaId`), null when none or not READY; the page then falls back on `logoStyle`. */
  logo: { url: string; width: number; height: number } | null;
  logoStyle: SiteLogoStyle;
}

/** Display options for the draw reveal screen, read next to the draw so the page needs no second request. */
export async function loadDrawRevealOptions(prisma: PrismaService, settings: AppSettingsService, env: { MEDIA_PUBLIC_BASE_URL?: string }): Promise<DrawRevealOptions> {
  const [theme, showLogo, logoMediaId, logoStyle] = await settings.getMany([
    tournamentSettings.drawRevealTheme,
    tournamentSettings.drawRevealShowLogo,
    publicSiteDisplaySettings.logoMediaId,
    publicSiteDisplaySettings.logoStyle,
  ]);
  const row = showLogo && logoMediaId ? await prisma.mediaAsset.findUnique({ where: { id: logoMediaId }, select: { status: true, variants: true, altText: true, altTextEn: true } }) : null;
  const image = toPublicImage(row, mediaPublicBaseUrl(env), LOGO_MIN_WIDTH);
  return { theme, showLogo, logo: image ? { url: image.url, width: image.width, height: image.height } : null, logoStyle };
}
