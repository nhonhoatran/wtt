import { BRAND_WORDMARK } from '@kamito/ui-tokens';
import { useState } from 'react';
import type { RevealOptions } from './draw-reveal-plan';
import type { RevealTheme } from './draw-reveal-theme';
import styles from './draw-reveal.module.css';

interface DrawRevealLogoProps {
  options: RevealOptions | undefined;
  siteName: string;
  theme: RevealTheme;
}

/**
 * Site brand in the header, in the same order as the public site: the uploaded logo, else the VTTF wordmark
 * (`logoStyle` WORDMARK), else the site name as text. A logo that fails to load drops to the wordmark so the header never shows a broken image.
 * Uploaded logos are made for light backgrounds, so on the dark stage they sit on a light plate.
 */
export function DrawRevealLogo({ options, siteName, theme }: DrawRevealLogoProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!options?.showLogo) return null;
  const logo = options.logo && options.logo.url !== failedUrl ? options.logo : null;
  if (logo) {
    return (
      <span className={styles.logoPlate} data-theme={theme} data-testid="reveal-logo" data-kind="image">
        <img className={styles.logoImage} src={logo.url} width={logo.width} height={logo.height} alt={siteName} onError={() => setFailedUrl(logo.url)} />
      </span>
    );
  }
  if (options.logoStyle === 'TEXT') {
    return <span className={styles.logoText} data-testid="reveal-logo" data-kind="text">{siteName}</span>;
  }
  const { width, height, polygons } = BRAND_WORDMARK;
  return (
    <svg className={styles.logoWordmark} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={siteName} fill="currentColor" data-testid="reveal-logo" data-kind="wordmark">
      {polygons.map((points) => <polygon key={points} points={points} />)}
    </svg>
  );
}
