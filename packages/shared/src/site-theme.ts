export const SITE_THEME_NAMES = ['CLASSIC', 'NATIONAL'] as const;
export type SiteThemeName = (typeof SITE_THEME_NAMES)[number];

/** Old cached API responses and unknown values keep the established appearance. */
export function resolveSiteTheme(value?: string | null): SiteThemeName {
  return value === 'NATIONAL' ? 'NATIONAL' : 'CLASSIC';
}
