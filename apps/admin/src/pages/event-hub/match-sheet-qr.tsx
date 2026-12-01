import { QRCode } from 'antd';
import { resultsLink } from '../dashboard/pending-match-status';

/** The admin URL that opens the match in the score drawer; it needs a signed-in admin session, so no secret is printed. */
export function matchSheetUrl(match: { eventId: string; id: string }): string {
  return new URL(resultsLink(match), window.location.origin).toString();
}

/** Pixel size of the code; keep equal to --sheet-qr-size in match-sheets-print.module.css (the title makes room for it). */
const QR_SIZE = 80;

/** Ink and paper come from the sheet's own properties (paper has no theme). `data-qr-url` exposes the encoded text; tests cannot decode the SVG. */
export function MatchSheetQr({ eventId, matchId, matchNo }: { eventId: string; matchId: string; matchNo: number }) {
  const url = matchSheetUrl({ eventId, id: matchId });
  return (
    <span data-qr-url={url} style={{ display: 'block', lineHeight: 0 }}>
      <QRCode
        type="svg"
        value={url}
        size={QR_SIZE}
        bordered={false}
        color="var(--sheet-ink)"
        bgColor="var(--sheet-paper)"
        errorLevel="M"
        aria-label={`Mã QR mở trận #${matchNo} để nhập tỷ số`}
        style={{ padding: 0 }}
      />
    </span>
  );
}
