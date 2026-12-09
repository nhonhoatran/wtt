import type { PublicImage } from './public-event-contract.js';
import type { SiteLogoStyle, SiteNavKey, SiteSocialPlatform } from './public-site-display-settings.js';
import type { SiteThemeName } from './site-theme.js';

export interface PublicSiteDisplay {
  /** Missing in cached pre-theme responses; consumers fall back to CLASSIC. */
  theme?: SiteThemeName;
  /** Uploaded logo (site.logoMediaId); null = none, the header uses `logoStyle`. */
  logo: PublicImage | null;
  /** WORDMARK = VTTF SVG wordmark, TEXT = site name as text; ignored while `logo` is set. */
  logoStyle: SiteLogoStyle;
  navItems: { key: SiteNavKey; labelVi?: string; labelEn?: string }[];
  socialLinks: { platform: SiteSocialPlatform; url: string }[];
  tagline: { vi: string; en: string } | null;
  /** Empty string = hide the registration button. */
  registrationUrl: string;
  /** 0 = the "expiring soon" label is off. */
  rankingExpiringSoonDays: number;
  /** Slug of the CMS page explaining how points work; null = hide the link. */
  rankingPointsGuideSlug: string | null;
  /** Related matches listed beside a match. */
  matchRelatedLimit: number;
  /** false = hide the "Tóm tắt" sentence on the match page. */
  showMatchSummary: boolean;
  /** false = hide the "Đường đến trận này" block on the match page. */
  showMatchPath: boolean;
  /** IANA zone the public site uses for calendar-day computations ("today"). */
  timezone: string;
}

/** Site-wide values the public site reads on every request (site name, proxy rate limits, display settings). */
export interface PublicSiteConfig {
  siteName: { vi: string; en: string };
  rateLimit: { windowSeconds: number; maxRequests: number; searchMaxRequests: number; maxTrackedIps: number };
  contactRateLimit: { windowSeconds: number; maxRequests: number };
  display: PublicSiteDisplay;
  /** Master switch `publicAccounts.enabled`; false closes every visitor-account feature. */
  publicAccountsEnabled: boolean;
  /** Installable-site (PWA) switch and the short name under the app icon ('' = use the site name). */
  pwa: { enabled: boolean; shortName: string };
}

export interface PublicSitemap {
  events: {
    slug: string;
    updatedAt: string;
    tabs: { matches: boolean; info: boolean };
    subEvents: { code: string; drawKinds: ('MAIN' | 'QUALIFYING')[]; hasGroups: boolean; entryCount: number }[];
  }[];
  articles: { slug: string; updatedAt: string }[];
  pages: { slug: string; updatedAt: string }[];
  videos: { slug: string; updatedAt: string }[];
  matches: { eventSlug: string; matchNo: number; updatedAt: string }[];
}
