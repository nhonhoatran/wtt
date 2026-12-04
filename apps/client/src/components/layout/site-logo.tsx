import { BRAND_WORDMARK } from '@kamito/ui-tokens';
import type { SiteChromeDisplay } from '../../lib/site-display';
import styles from './header.module.css';

/**
 * Home-link content, in this order: the uploaded logo, the VTTF wordmark (`logoStyle` WORDMARK), else the site name as text
 * with the accent bar. Image modes keep the site name as the accessible name.
 */
export function SiteLogo({ siteName, logo, logoStyle }: { siteName: string } & Pick<SiteChromeDisplay, 'logo' | 'logoStyle'>) {
  if (logo) {
    return <img className={styles.logoImage} src={logo.url} width={logo.width} height={logo.height} alt={siteName} />;
  }
  if (logoStyle === 'WORDMARK') {
    const { width, height, polygons } = BRAND_WORDMARK;
    return (
      <svg className={styles.logoWordmark} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={siteName} fill="currentColor">
        {polygons.map((points) => <polygon key={points} points={points} />)}
      </svg>
    );
  }
  return (
    <>
      <span className={styles.wordmarkText}>{siteName}</span>
      <span aria-hidden="true" className={styles.mark} />
    </>
  );
}
