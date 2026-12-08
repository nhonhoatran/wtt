import type { PublicImage } from '@kamito/shared';
import { mediaPublicBaseUrl } from '../media/media-dtos.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { toPublicImage } from './public-event.serializer.js';

/** The header logo is at most 64 px tall; 320 px wide covers a wide wordmark at 2x. */
const LOGO_MIN_WIDTH = 320;

/** The site logo (`site.logoMediaId`) as a public image; missing or not-yet-READY media gives null so callers fall back on `logoStyle`. */
export async function loadSiteLogo(prisma: PrismaService, env: { MEDIA_PUBLIC_BASE_URL?: string }, logoMediaId: string | null): Promise<PublicImage | null> {
  const row = logoMediaId ? await prisma.mediaAsset.findUnique({ where: { id: logoMediaId }, select: { status: true, variants: true, altText: true, altTextEn: true } }) : null;
  return toPublicImage(row, mediaPublicBaseUrl(env), LOGO_MIN_WIDTH);
}
