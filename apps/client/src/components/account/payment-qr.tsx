import 'server-only';
import { correction, generate } from 'lean-qr';
import styles from './account.module.css';

const QUIET_ZONE = 4;

/** One path of dark modules: each horizontal run is a rectangle, so the markup stays small. */
function darkModulesPath(code: ReturnType<typeof generate>): string {
  let path = '';
  for (let y = 0; y < code.size; y += 1) {
    let x = 0;
    while (x < code.size) {
      if (!code.get(x, y)) { x += 1; continue; }
      const start = x;
      while (x < code.size && code.get(x, y)) x += 1;
      path += `M${start + QUIET_ZONE} ${y + QUIET_ZONE}h${x - start}v1h-${x - start}z`;
    }
  }
  return path;
}

/**
 * VietQR of `payload`, drawn on the server as inline SVG: no script, no image service, nothing sent to a third
 * party. Black on white with the standard 4-module quiet zone. Renders nothing when the payload cannot be encoded.
 */
export function PaymentQr({ payload, label, hint }: { payload: string; label: string; /** Phone-only advice; rendered with the QR or not at all. */ hint: string }) {
  let code: ReturnType<typeof generate>;
  try {
    code = generate(payload, { minCorrectionLevel: correction.M });
  } catch (error) {
    console.error('payment qr failed', error);
    return null;
  }
  const size = code.size + QUIET_ZONE * 2;
  return (
    <div className={styles.qrBox}>
      <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className={styles.qr}>
        <path d={darkModulesPath(code)} fill="currentColor" />
      </svg>
      <p className={`${styles.meta} ${styles.qrHint}`}>{hint}</p>
    </div>
  );
}
