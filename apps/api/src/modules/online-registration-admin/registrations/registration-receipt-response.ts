const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Receipts are private images: never cached, never sniffed, never embedded or scripted. */
export function receiptHeaders(mime: string, code: string): Record<string, string> {
  return {
    'Content-Type': mime,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Content-Disposition': `inline; filename="${code}.${EXTENSIONS[mime] ?? 'bin'}"`,
  };
}
