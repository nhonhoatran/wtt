# UI consistency checklist, phase 05c (installable public site / PWA)

Written 2026-12-08 against `main` (db43521). Patterns were read by hand from sibling screens: the public footer (`site-footer.tsx`, `footer.module.css`, `footer-social-links.tsx`), the header brand (`site-logo.tsx`, `header.module.css`), the auto-refresh status line (`auto-refresh.tsx`), the 01b icons (`app/icon.svg`, `apple-icon.png`), and admin `/settings` rows (`settings-field.tsx`, `boolean` and `text` editors). If this file and the code disagree, the code wins.

## References chosen
- Install button → footer `.bottom` row (dark ink background, 13 px text, `rgb(255 255 255 / 75%)`, 1 px top border). It sits on the same line as "© year site", pushed right on ≥ 768 px and wrapping under it on mobile. Focus ring is the same as the other footer links (`outline: 2px solid var(--color-live)`, offset 2 px).
- Help line → plain text under the button in the same `.bottom` colour/size. No modal, no toast, no new component library.
- Admin rows → the generic `SettingField` frame: `boolean` (switch) for "Cho cài site như ứng dụng (PWA)" and `text` (max 12) for "Tên ngắn dưới biểu tượng ứng dụng". Both are in the "Hiển thị site công khai" group next to "Kiểu logo đầu trang". No admin code change.
- Offline page → standalone HTML with no site chrome. It uses token values only (`ink`, `surface`, `primary`, body font stack fallback). It must not look like an error crash: a calm centred card.
- Icons → the 01b monogram (red square, white VT/TF). The maskable variant is full bleed with the same letters inside the 80 % safe zone.

## Dimensions (the contract to verify)
| Element | Desktop (1280) | Mobile (≤ 640 / 375) |
|---|---|---|
| Install button | text button, 13 px, min-height 32 px, underline on hover like footer links, right of © line | min-height 44 px (touch target), full row under © line, left aligned |
| Help line | max-width 40em, 13 px, `role="note"` region linked by `aria-controls` | wraps, same |
| Offline card | max-width 480 px, centred, padding 32 px, icon 64 px | padding 24 px, icon 56 px, no horizontal scroll at 320 px |
| Offline h1 | 22 px / 700 | 20 px |
| "Thử lại" link | button look: primary background, white text, min-height 44 px, radius `tokens.radius.card` | full width |
| Manifest icons | 192, 512, maskable 512; maskable letters stay inside the circle crop (Chrome DevTools maskable preview) | — |

## Copy (Vietnamese first, English parity)
- Footer: "Cài ứng dụng" / "Install app".
- iOS help: "Trên iPhone/iPad: bấm nút Chia sẻ rồi chọn “Thêm vào MH chính”." / "On iPhone/iPad: tap Share, then “Add to Home Screen”."
- Other help: "Mở menu trình duyệt rồi chọn “Cài đặt ứng dụng” hoặc “Thêm vào màn hình chính”." / "Open the browser menu and choose “Install app” or “Add to Home screen”."
- Offline: "Không có kết nối mạng" · "Kiểm tra Wi-Fi hoặc dữ liệu di động rồi thử lại. Tỷ số trực tiếp chỉ cập nhật khi có mạng." · "Thử lại"; English block: "You are offline" · "Check Wi-Fi or mobile data and try again. Live scores update only when online." · "Try again".
- Settings label/description exactly as in phase-05c "Switch".
- New i18n keys live only under top-level `"pwa"` in `vi.json`/`en.json` (append only, shared files with parallel lanes).

## Files and elements
- [ ] `components/pwa/install-app-button.tsx` + `.module.css`: a `<button type="button">`, never a link. Hidden (`return null`) when off, in standalone display mode, and before hydration (no layout shift: it sits at the end of `.bottom`). `@media print { display: none }`.
- [ ] `components/layout/site-footer.tsx`: only adds the button slot in `.bottom`. Wordmark, groups, sponsors and © text are unchanged.
- [ ] `components/pwa/pwa-registrar.tsx`: renders nothing (no DOM).
- [ ] `<head>` when on: `link[rel=manifest]`, `meta[name=theme-color]` = `#0A0A0A` (ink, same as header bar), `apple-mobile-web-app-*`. When off: no change versus `main`.
- [ ] `/offline.html`: `lang="vi"`, en block `lang="en"`, one h1 (vi) and an h2 for en, icon `alt=""` (decorative), contrast AA on white.

## Verify (vi and en; 375, 390 and 1280; switch on and off)
- [ ] Off: footer and head identical to `main` screenshots.
- [ ] On, Chromium desktop: footer shows "Cài ứng dụng"; click opens the native install dialog (manual) or the help line (Playwright, no prompt event).
- [ ] On, iPhone Safari (staging): button shows the iOS help; after Add to Home Screen the icon shows VT/TF and the label = short name or site name; the app opens with no browser bar and a dark status bar matching the header.
- [ ] On, Android Chrome (staging): install, launch, splash uses the white background + icon; maskable icon not clipped.
- [ ] Offline (airplane mode) from the installed app: offline card renders centred, "Thử lại" reachable by keyboard and thumb, 44 px target; back online → real page.
- [ ] Keyboard: Tab reaches "Cài ứng dụng"; focus ring visible on the dark footer; `aria-expanded` toggles; screen reader reads the help line.
- [ ] Axe scan (existing accessibility spec pattern) on `/vi` with the switch on: 0 violations.
