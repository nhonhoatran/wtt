import { tokens, type Tokens } from '@kamito/ui-tokens';

export const OFFLINE_PAGE_PATH = '/offline.html';
/** No script, no external resource; only the brand icon from the same origin. */
export const OFFLINE_PAGE_CSP = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'";

function pageStyle({ color, radius, font }: Tokens): string {
  return `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;background:${color.surfaceMuted};color:${color.ink};font-family:${font.family}}
main{width:100%;max-width:480px;padding:24px;background:${color.surface};border:1px solid ${color.border};border-radius:${radius.card}px;text-align:center}
img{width:56px;height:56px}
h1{margin:16px 0 8px;font-size:20px;font-weight:700}
h2{margin:0 0 8px;font-size:16px;font-weight:700}
p{margin:0 0 16px;line-height:1.5;color:${color.textMuted}}
a{display:flex;align-items:center;justify-content:center;min-height:44px;padding:0 16px;background:${color.primaryText};color:${color.surface};border-radius:${radius.card}px;font-weight:700;text-decoration:none}
a:focus-visible{outline:2px solid ${color.ink};outline-offset:2px}
section[lang=en]{margin-top:24px;padding-top:24px;border-top:1px solid ${color.border}}
@media(min-width:640px){main{padding:32px}img{width:64px;height:64px}h1{font-size:22px}a{display:inline-flex}}
`.replace(/\n/g, '');
}

/** Bilingual (vi first) offline fallback. `href=""` reloads the URL the visitor asked for. */
export function offlinePageHtml(palette: Tokens = tokens): string {
  return `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="${palette.color.ink}"><title>VTTF</title><style>${pageStyle(palette)}</style></head>
<body><main>
<img src="/icon.svg" alt="" width="64" height="64">
<section lang="vi"><h1>Không có kết nối mạng</h1><p>Kiểm tra Wi-Fi hoặc dữ liệu di động rồi thử lại. Tỷ số trực tiếp chỉ cập nhật khi có mạng.</p><a href="">Thử lại</a></section>
<section lang="en"><h2>You are offline</h2><p>Check Wi-Fi or mobile data and try again. Live scores update only when online.</p><a href="">Try again</a></section>
</main></body></html>
`;
}
