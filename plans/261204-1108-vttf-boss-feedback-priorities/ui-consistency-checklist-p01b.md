# UI-consistency checklist — P01b VTTF brand (logo setting, wordmark, icons, admin title)

Written 2026-12-04 against branch `v1/p01b` (worktree `F:/wtt-wt/v1-p01b`, on top of `v1/p01c`), after reading `site-header.tsx`, `header.module.css`, `admin-sider.tsx`, `settings-field.tsx`, `media-upload-field.tsx` and the existing upload forms (event banner, player photo, event-type logo). If this file and the code disagree, the code wins.

## References chosen
- Public header logo → today's `.wordmark` link: dark `--color-ink` bar, fixed 56 px `headerInner`, `10px 0` link padding, white text (`--color-surface`), container aligned, no new spacing.
- Admin "Logo site" row → the other upload rows (`MediaUploadField` inside a `Form.Item`): preview image (max `controlHeight * 3`), "Chọn ảnh"/"Đổi ảnh" + "Xóa ảnh", hint as secondary text. The generic `SettingField` frame (label, "Đã chỉnh" tag, description, "Mặc định: …", "Khôi phục mặc định") is unchanged.
- Admin sider brand block → the existing 36 px square (radius `tokens.radius.card`); the SVG icon replaces the letter square only when `logoStyle = WORDMARK`.

## Dimensions (the contract to verify)
| Element | Desktop | Mobile (≤ 640 px) |
|---|---|---|
| Header bar | 56 px, unchanged | unchanged |
| Uploaded logo image (`.logoImage`) | max-height 36 px (= 56 − 2×10 link padding), max-width 200 px, `object-fit: contain` | max-height 28 px, max-width 140 px |
| VTTF wordmark svg (`.logoWordmark`) | height 22 px (the old 22 px text size), width auto, `currentColor` = white | height 18 px |
| Text style (`TEXT`) | exactly today's text + 4 px red bar | exactly today's (16 px, `max-width: 12em`) |
| Admin sider brand icon | 36 × 36, `alt=""`, decorative; site name text beside it unchanged | same |
Logo `alt` = site name (vi or en per locale through `siteName`); the SVG wordmark has `role="img"` + `aria-label` = site name. In every mode the home link keeps its accessible name = site name and `href="/{locale}"`.

## Files and elements
- [ ] `components/layout/site-logo.tsx` (new): order is uploaded logo → `logoStyle` WORDMARK svg → text + `.mark` bar. The red `.mark` bar shows only in the text branch.
- [ ] `components/layout/site-header.tsx`: Link content replaced by `<SiteLogo>`; nav, search, language switcher, register and account links untouched (order, gaps).
- [ ] `components/layout/header.module.css`: `.logoImage`, `.logoWordmark` plus mobile overrides; nothing else changed.
- [ ] Public `<head>` on every `/vi` and `/en` page: `link[rel=icon]` (`favicon.ico` 48x48 and `icon.svg`), `link[rel=apple-touch-icon]` (180x180). `/icon.svg`, `/apple-icon.png`, `/favicon.ico` answer 200 with no redirect.
- [ ] Admin: `index.html` favicon `/favicon.svg`; tab title `"<site.name vi> · Quản trị giải đấu"` once identity has loaded (login page keeps "Quản trị giải đấu").
- [ ] Admin `/settings`, group "Hiển thị site công khai": new rows "Logo site" (upload) and "Kiểu logo đầu trang" (choice: "Logo chữ VTTF" / "Tên site (chữ)") sit next to the other display rows.

## Verify (vi and en, desktop 1280 and mobile 375)
- [ ] Default (nothing set): header shows the white VTTF wordmark, vertically centred in the 56 px bar, no red bar, link focus ring visible; nav and right-hand actions at the same positions as before. Tab icon shows the red square with VT/TF (V alone at 16 px).
- [ ] `logoStyle = TEXT`: header identical to the pre-change screenshot (text "GIẢI BÓNG BÀN KAMITO" + red bar), mobile wraps as before.
- [ ] Upload a wide logo (e.g. 1200 x 200) and a square logo: neither exceeds the caps above; header height stays 56 px; no horizontal scroll at 375 px; transparent PNG reads on the dark bar (hint text says "nền trong hoặc trắng").
- [ ] Set then clear the logo in `/settings`: header returns to the `logoStyle` look without deploy (allow the settings cache window); "Đã chỉnh" tag and "Khôi phục mặc định" behave as for other rows.
- [ ] Upload row: shows preview after selecting, "Xóa ảnh" clears; the value is set only once the upload is READY (progress tag while processing); default text reads "Để trống (hiện kiểu logo đã chọn)".
- [ ] Admin sider (desktop and drawer): `WORDMARK` shows the red VT/TF square, `TEXT` shows the letter square; both 36 px, same alignment with the name and "Quản trị giải đấu".
- [ ] Admin tab: favicon visible on login and after sign-in; title changes after sign-in; renaming `site.name` to "VTTF" shows "VTTF · Quản trị giải đấu" after reload.
- [ ] Keyboard: skip link still first; Tab reaches the logo link, focus outline visible on the dark bar.
- [ ] axe: no new violations (svg has a name; image has alt).

## Known edges (accepted)
- `/auth/me` now also returns `logoStyle`; a stale tab shows the old sider mark until reload.
- Uploaded logos are re-encoded to WebP by the media pipeline (no SVG upload path).
