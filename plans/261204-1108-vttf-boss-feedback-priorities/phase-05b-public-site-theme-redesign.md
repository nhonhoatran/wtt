# Phase 05b — Đổi giao diện (theme) site công khai (Wave V5, mục 5b)

**Trạng thái (2026-12-10): A “Quốc gia” đã commit `6a14e852` và gộp/push `main` `ed743f1f` sau local QA/review. CI 48362898708 bắt lỗi dịch chuyển font trên Linux; bản sửa `a92000d9` đã đạt QA production-local `run04` + `run05-tail` và review 9,5/10 trên source cuối. Còn CI tích hợp trên HEAD phát hành; staging và thiết bị thật vẫn là cổng riêng.**

Cook (sau khi owner chọn): `/ck:cook --auto F:/wtt/plans/261204-1108-vttf-boss-feedback-priorities/phase-05b-public-site-theme-redesign.md`
Phụ thuộc: 01b (brand mark, `site.logoStyle`), 05c (manifest đọc màu token). Worktree `F:/wtt-wt/v5-p05b`, nhánh `v5/p05b`. Không migration.

## Context Links
- plan.md dòng "5b Redesign giao diện (theme)"; nguyên tắc cốt lõi 1–2 (không xóa code, có công tắc, mặc định = hiện tại)
- Ảnh so sánh cho owner: [visuals/05b-theme-options.html](visuals/05b-theme-options.html) (mở bằng trình duyệt, 3 phương án + cột "Hiện tại")
- Token: `packages/ui-tokens/src/tokens.ts`, `build-css-variables.ts`, `scripts/write-tokens-css.mjs` (sinh `dist/tokens.css`), `antd-theme.ts` (admin, **không đổi**)
- Client: `apps/client/src/app/[locale]/layout.tsx` (import `tokens.css`, font Archivo qua `next/font`), `[locale]/global.css`, 70+ file `*.module.css` trong `src/components`
- Nơi đọc token bằng TS: `lib/readable-text-color.ts`, `lib/pwa/web-app-manifest.ts`, `lib/pwa/offline-page-html.ts`, `generateViewport` trong `layout.tsx`, `components/layout/site-logo.tsx`
- Setting mẫu: `packages/shared/src/public-site-display-settings.ts` (`logoStyle`, editor `choice`), e2e helper `apps/client/tests/e2e/support/content-settings.ts` (`withAppSetting`)
- Lịch sử giao diện: `docs/public-site-figma-redesign.md` (C1–C11, axe 0 lỗi, Lighthouse 100)

## Overview
Ưu tiên P2 · đề xuất · công sức: A = S–M (~1,5 ngày), B = M (~2,5 ngày), C = L (~5 ngày).
Sếp muốn site trông "ra dáng giải quốc gia". Phase này đưa 3 phương án để chọn. Sau khi chọn, giao diện mới nằm sau một công tắc `site.theme`, mặc định = giao diện hiện tại, nên deploy xong site không đổi gì cho đến khi vận hành bật.

## Hiện trạng giao diện (ghi lại để so và để quay về)
| Nhóm | Giá trị hiện tại |
|---|---|
| Màu chính | `primary #EC1E24`, `primaryStrong #A31115`, `primaryText #D71920` |
| Nền tối / dữ liệu | `ink #0A0A0A` (đầu trang, hero), `data #0F285D` (dải kết quả, BXH trang chủ, bảng tỷ số), `dataDeep #0F2452` |
| Điểm nhấn live | `live #E3F42A` (chỉ trên nền navy/đen) |
| Trung tính | `border #E5E5E5`, `lineStrong #A3A3A3`, `textMuted #404040`, `textSubtle #737373`, `surface #FFFFFF`, `surfaceAlt #FAFAFA`, `surfaceMuted #F5F5F5` |
| Trạng thái | `success #15803D`, `successOnDark #4ADE80`, `dangerOnDark #FF8A8A`, `warningSurface #FEF3C7`, `warningText #78350F` |
| Chữ | Archivo 300–800, subset latin + vietnamese, `next/font`, gắn bằng class lên `<html>` |
| Cỡ chữ | Viết cứng px trong CSS module: 12/13/14 (phổ biến nhất), 16/18/22/28/32, tiêu đề lớn 40–64, `clamp(48px,14vw,88px)` |
| Bo góc | nút 4, thẻ 8, hero 20, pill 999 |
| Đổ bóng | gần như không có (chỉ `inset 3px 0 0 var(--color-primary)` ở 2 chỗ) |
| Khoảng | section 64/40, container 1520, lề 40/16 |

Kết quả rà code:
- **Không có mã màu hex viết cứng** trong CSS client; tất cả qua `var(--color-*)`. Đổi theme bằng biến CSS là khả thi cho A và B.
- Có ~30 chỗ `rgb(255 255 255 / x)` làm lớp phủ trên nền tối: đúng với A, B (panel vẫn tối); C cần xem lại.
- `--color-surface` vừa là **nền** vừa là **màu chữ trên panel tối** (`color: var(--color-surface)` ở dải kết quả, BXH trang chủ, bảng tỷ số, hero). Đây là lý do C (nền tối toàn trang) tốn công: phải tách thêm biến `onPanel`, `onPrimary`, `page`.
- Nút đỏ chính hiện tại: chữ trắng trên `#EC1E24` chỉ 4,40:1, **chưa đạt AA cho chữ thường** (câu hỏi Q10 cũ). A sửa luôn điểm này.
- Admin dùng chung `tokens` qua `antd-theme.ts`. Theme mới chỉ áp cho site công khai; admin giữ nguyên.

## Ba phương án
Đo tương phản bằng công thức WCAG 2.1 (cùng công thức với `contrastRatio` ở `readable-text-color.ts`). ✓ = đạt AA chữ thường (≥ 4,5:1).

### A — "Quốc gia" (ĐỀ XUẤT)
Đỏ cờ, vàng sao, đỏ sẫm; nền giấy ấm. Trang trọng, nhận ra ngay là giải cấp quốc gia.
| Token | Hex | Cặp kiểm | Tỷ lệ |
|---|---|---|---|
| primary | `#DA251D` | chữ trắng trên nút | 4,93 ✓ |
| primaryStrong | `#9E1A14` | chữ trắng (hover) | 8,04 ✓ |
| primaryText | `#B81D17` | trên trắng / trên `surfaceAlt` | 6,51 / 6,10 ✓ |
| ink | `#1A1210` | trên trắng | 18,45 ✓ |
| data | `#7A1712` | chữ trắng trên panel | 10,72 ✓ |
| dataDeep | `#5E110D` | — | — |
| live | `#FFCD00` | trên `data` / trên `ink` | 7,14 / 12,29 ✓ (không dùng trên nền trắng: 1,50) |
| textMuted | `#4A403C` | trên trắng / `surfaceAlt` | 10,05 / 9,42 ✓ |
| textSubtle | `#6E625D` | trên trắng / `surfaceAlt` | 5,89 / 5,52 ✓ |
| border / lineStrong | `#E9E1D8` / `#9F8F86` | chỉ đường kẻ | — |
| surface / surfaceAlt / surfaceMuted | `#FFFFFF` / `#FBF7F2` / `#F4EDE4` | — | — |
| successOnDark / dangerOnDark | giữ `#4ADE80` / `#FF8A8A` | trên `data` | 6,15 / 4,72 ✓ |

Chữ: **Be Vietnam Pro** 400–800 (thiết kế cho tiếng Việt, dấu đặt chuẩn). Cỡ chữ giữ nguyên thang hiện tại; tiêu đề `letter-spacing: -0.01em`.
Bo góc: nút 6, thẻ 12, hero 20, pill 999. Đổ bóng thẻ: `0 1px 2px rgb(26 18 16 / 0.06)`.
Trang:
- **Trang chủ:** đầu trang nâu đen, viền dưới vàng 3 px; dải kết quả đỏ sẫm, chữ "TRỰC TIẾP" vàng; hero chuyển đỏ sẫm → nâu đen; nút "Đăng ký" đỏ cờ.
- **Trang giải:** thẻ giải nền trắng trên nền giấy ấm, ô ngày `surfaceMuted`, pill "Mở đăng ký" đỏ.
- **Trận live:** bảng tỷ số đỏ sẫm, điểm ván hiện tại ô trắng chữ đỏ sẫm, chấm live vàng.
- **BXH:** bảng trắng, hạng 1–3 chữ đỏ, mũi tên tăng xanh lá, link "Xem toàn bộ" đỏ chữ.
Vì sao đề xuất: hợp tên VTTF và giải Vô địch Quốc gia; **chỉ đổi giá trị token + font + bo góc**, không sửa cấu trúc CSS nào → rủi ro thấp nhất, làm nhanh nhất; sửa luôn tương phản nút đỏ.

### B — "Mặt bàn"
Xanh mặt bàn thi đấu, cam quả bóng. Hiện đại, sáng, như ứng dụng thể thao.
| Token | Hex | Cặp kiểm | Tỷ lệ |
|---|---|---|---|
| primary | `#1F56D6` | chữ trắng / trên `surfaceAlt` | 6,25 / 5,82 ✓ |
| primaryStrong = primaryText | `#1A49B8` | chữ trắng / trên `surfaceAlt` | 7,81 / 7,27 ✓ |
| ink | `#0B1A33` | trên trắng | 17,36 ✓ |
| data | `#0B2F6B` | chữ trắng | 12,86 ✓ |
| dataDeep | `#082451` | — | — |
| live | `#FF8A3D` | trên `data` / trên `ink` | 5,48 / 7,40 ✓ (trên trắng 2,35: cấm) |
| textMuted | `#3E4A5E` | trên trắng / `surfaceAlt` | 8,95 / 8,33 ✓ |
| textSubtle | `#64708A` | trên trắng / `surfaceAlt` | 4,97 / 4,62 ✓ |
| border / lineStrong | `#DDE4EE` / `#9AA6BA` | đường kẻ | — |
| surface / surfaceAlt / surfaceMuted | `#FFFFFF` / `#F4F7FB` / `#EAF0F7` | — | — |
| successOnDark / dangerOnDark | `#4ADE80` / `#FF8A8A` | trên `data` | 7,38 / 5,67 ✓ |

Chữ: **Lexend** 400–800 (có subset vietnamese, chữ rộng dễ đọc trên điện thoại). Bo góc: nút 10, thẻ 14, hero 24. Đổ bóng thẻ: `0 1px 2px rgb(11 26 51 / .06), 0 6px 18px rgb(11 26 51 / .07)`.
Trang: đầu trang **nền trắng** chữ mực (khác hiện tại), dải kết quả navy, hero navy chuyển tối; thẻ nổi bằng bóng mềm trên nền xanh nhạt; bảng tỷ số navy, live cam; BXH hạng 1–3 xanh.
Cân nhắc: mất màu đỏ thương hiệu (đỏ chỉ còn báo lỗi); đầu trang nền trắng cần sửa `header.module.css` (thêm biến `--header-bg`/`--header-fg`) và thêm `box-shadow: var(--shadow-card)` vào ~8 file thẻ.

### C — "Trận đêm"
Nền tối kiểu đồ họa truyền hình, số chữ hẹp, vàng chanh cho tỷ số.
| Token | Hex | Cặp kiểm | Tỷ lệ |
|---|---|---|---|
| page (mới) | `#0B0E14` | chữ `#F2F4F8` | 17,54 ✓ |
| surface (thẻ) | `#151A24` | chữ `#F2F4F8` | 15,83 ✓ |
| data (panel) | `#1C2740` | chữ `#F2F4F8` | 13,49 ✓ |
| primary | `#FF4D5A` | **chữ tối** `#0B0E14` | 5,94 ✓ (chữ trắng 3,25 ✗ → cần `onPrimary`) |
| live | `#C8F31D` | trên thẻ / panel | 13,52 / 11,53 ✓ |
| textMuted | `#A3ADBF` | trên thẻ / panel | 7,71 / 6,57 ✓ |
| textSubtle | `#7C879B` | trên thẻ | 4,81 ✓ |
| border / lineStrong | `#262E3D` / `#3A4457` | đường kẻ | — |
| successOnDark / dangerOnDark | `#4ADE80` / `#FF8A8A` | trên panel | 8,53 / 6,55 ✓ |

Chữ: **Barlow** (thân) + **Barlow Condensed** 600–800 (số, tỷ số); cả hai có vietnamese. Bo góc: nút 8, thẻ 12, hero 16; không đổ bóng, dùng viền 1 px.
Cân nhắc: phải tách biến `--color-on-panel`, `--color-on-primary`, `--color-page` và sửa ~90 chỗ `color: var(--color-surface)`; bản in (`@media print`) phải ép nền sáng; logo/ảnh nhà tài trợ nền trắng lộ khung; nắng ngoài trời khó đọc hơn. Hợp làm **màn hình lớn tại nhà thi đấu** hơn là theme toàn site.

### So sánh nhanh
| | Hiện tại | A Quốc gia | B Mặt bàn | C Trận đêm |
|---|---|---|---|---|
| Cảm giác | thể thao chung | quốc gia, trang trọng | hiện đại, sáng | truyền hình, kịch tính |
| Nút chính AA | ✗ 4,40 | ✓ 4,93 | ✓ 6,25 | ✓ 5,94 (chữ tối) |
| Sửa cấu trúc CSS | — | không | ít (đầu trang, bóng) | nhiều |
| Công sức | — | S–M | M | L |

**Đề xuất: A.** Nếu sếp thích C, đề xuất dùng C cho màn hình lớn/màn bốc thăm (đã có `draw.revealScreen.theme` dark ở phase 08) thay vì cả site.

## Switch
| Key | Kiểu / mặc định | Nhóm | Đọc ở | Tác dụng |
|---|---|---|---|---|
| `site.theme` | `'CLASSIC' \| 'NATIONAL'`, **`'CLASSIC'`** | display | API `/site` → `display.theme` → `layout.tsx` | `CLASSIC` = HTML giống hệt hôm nay (không thêm thuộc tính). NATIONAL = `<html data-site-theme="national">` → biến CSS + font của theme |

Nhãn admin (tiếng Việt, `/settings`): label "Giao diện site công khai"; mô tả "Đổi màu, kiểu chữ và bo góc của site công khai. 'Giao diện hiện tại' giữ nguyên như trước. Trang quản trị không đổi."; editor `choice`: `CLASSIC` → "Giao diện hiện tại", `NATIONAL` → "Quốc gia (đỏ – vàng)".
Chỉ thêm đúng 1 giá trị cho phương án được chọn (YAGNI); không làm cả 3.

## Requirements
- F1 Setting `site.theme` (shared), whitelist `display.theme` trên `/site`, admin chọn được, có audit như mọi AppSetting.
- F2 `CLASSIC`: HTML, CSS biến `:root` và font **không đổi byte** so với trước phase (Playwright so `data-site-theme` vắng mặt + computed `--color-primary` = `#EC1E24`).
- F3 Theme mới: mọi biến `--color-*`, `--radius-*`, font, `--shadow-card` lấy từ theme; mọi cặp chữ/nền liệt kê ở bảng trên ≥ 4,5:1 (unit test), axe 0 lỗi `color-contrast` trên 18 route × vi/en × 2 viewport.
- F4 Font theme tải bằng `next/font` (subset `latin` + `vietnamese`, `display: swap`, `preload: false` khi chưa là mặc định) → CLASSIC không tải thêm font.
- F5 Chỗ đọc token bằng TS (viewport `themeColor`, manifest PWA `theme_color`/`background_color`, trang offline, `readableTextColor`) dùng màu của theme đang bật.
- F6 Admin (antd) không đổi. Favicon/icon PWA giữ nguyên file 01b (xem Rủi ro).
- NF: không xóa giá trị token cũ; mỗi file mới ≤ 200 dòng; không thêm thư viện.

## Architecture
```
packages/ui-tokens/src/tokens.ts            (giữ nguyên = CLASSIC; thêm shadow.card = 'none' → --shadow-card: none, không đổi giao diện)
packages/ui-tokens/src/site-themes.ts       (mới) SITE_THEMES = { CLASSIC: tokens, NATIONAL: defineSiteTheme({ color: {...}, radius: {...}, shadow: {...} }) }
packages/ui-tokens/src/contrast-ratio.ts    (mới) contrastRatio() dùng chung (client re-export, không xóa hàm cũ)
packages/ui-tokens/scripts/write-tokens-css.mjs → dist/tokens.css (y như cũ) + dist/site-themes.css:
   :root[data-site-theme="national"] { chỉ các biến khác CLASSIC; font-family: var(--font-site-national), system-ui, ... }
AppSetting site.theme → PublicSiteQuery → display.theme → getSiteChromeDisplay() → layout.tsx
   <html lang className={archivo.className + ' ' + nationalFont.variable} data-site-theme={theme === 'CLASSIC' ? undefined : 'national'}>
```
Selector `:root[data-site-theme]` (độ ưu tiên 0,2,0) thắng class font Archivo (0,1,0) nên không cần sửa class cũ.

## Related Code Files
- Tạo: `packages/ui-tokens/src/site-themes.ts`, `site-themes.test.ts`, `contrast-ratio.ts`, `contrast-ratio.test.ts`; `apps/client/src/lib/site-theme.ts` (map setting → thuộc tính + bộ token); `apps/client/tests/e2e/site-theme.spec.ts`; `ui-consistency-checklist-p05b.md`
- Sửa (token): `packages/ui-tokens/src/tokens.ts` (thêm `shadow`), `build-css-variables.ts` (+ `--shadow-*`, hàm `buildThemeCssText(name)`), `build-css-variables.test.ts`, `scripts/write-tokens-css.mjs`, `index.ts`, `package.json` (export `./site-themes.css`)
- Sửa (shared/API): `packages/shared/src/public-site-display-settings.ts` (+ `theme`), test của nó, `public-site-contract.ts` (`display.theme`), `apps/api/src/modules/public-events/public-site.query.ts`, `apps/api/test/public-site.e2e-spec.ts`
- Sửa (client): `app/[locale]/layout.tsx` (import css, font, thuộc tính, `generateViewport`), `lib/site-display.ts`, `lib/readable-text-color.ts`, `lib/pwa/web-app-manifest.ts`, `lib/pwa/offline-page-html.ts`, `tests/e2e/support/content-settings.ts` (+ `withSiteTheme`), `tests/e2e/accessibility.spec.ts` (chạy thêm lượt theo theme)
- Chỉ khi chọn B: `components/layout/header.module.css` (biến `--header-bg/fg`, mặc định = giá trị cũ), ~8 file thẻ thêm `box-shadow: var(--shadow-card)`
- Chỉ khi chọn C: thêm `onPanel/onPrimary/page` vào token (mặc định = `surface`), thay dần `color: var(--color-surface)` trên panel bằng `var(--color-on-panel)` (~90 chỗ), ép sáng trong `@media print`
- Docs: `docs/public-site.md` (mục Theme), `docs/design-guidelines.md` nếu có
- Không động: `antd-theme.ts`, file icon 01b, mọi tên `kamito`, `apps/admin/**`

## Implementation Steps
1. `ui-consistency:finding-patterns` trên đầu trang, dải kết quả, hero, thẻ giải, bảng tỷ số, BXH; ghi `ui-consistency-checklist-p05b.md` kèm bảng hiện trạng ở trên (`ui-consistency:values`).
2. `contrast-ratio.ts` trong ui-tokens; `readable-text-color.ts` import lại từ đó, giữ nguyên export.
3. `tokens.ts` + `shadow: { card: 'none' }`; `buildCssVariables` phát `--shadow-*`. Kiểm `dist/tokens.css` chỉ thêm đúng 1 dòng.
4. `site-themes.ts`: kiểu `SiteThemeName`, `SITE_THEMES`, `defineSiteTheme(overrides)` (gộp sâu vào `tokens`), `siteTokens(name)`; bảng `REQUIRED_CONTRAST_PAIRS` (cặp chữ/nền + ngưỡng 4,5 hoặc 3).
5. `write-tokens-css.mjs` sinh `site-themes.css` chỉ chứa phần khác CLASSIC; export trong `package.json`.
6. Shared setting `site.theme` (enum, mặc định `CLASSIC`, editor `choice`), contract `display.theme`, API query + whitelist e2e.
7. Client: `lib/site-theme.ts` (`themeAttribute(theme)`, `themeTokens(theme)`); `layout.tsx` import `site-themes.css`, khai báo font theme `preload: false` + `variable`, gắn `data-site-theme`; `generateViewport`, manifest, offline page dùng `themeTokens`.
8. (B/C) sửa CSS cấu trúc như mục Related Code Files, luôn với giá trị mặc định = cũ.
9. Test, docs, `ui-consistency:verifying` (trang chủ, giải, trận live, BXH; vi/en; 390 + 1440; CLASSIC và theme mới).

## Tests
- ui-tokens: `site-themes.test.ts` — theme mới có đủ khóa như `tokens`; mọi cặp `REQUIRED_CONTRAST_PAIRS` đạt ngưỡng; `CLASSIC` === `tokens`. `build-css-variables.test.ts` — `tokens.css` CLASSIC chỉ thêm `--shadow-card: none`; `site-themes.css` chỉ chứa selector `[data-site-theme=...]`.
- shared: khóa, mặc định `CLASSIC`, enum từ chối giá trị lạ.
- API: `public-site.e2e-spec.ts` — `display.theme` mặc định `CLASSIC`; đặt `NATIONAL` → trả `NATIONAL`.
- Client unit: `site-theme.test.ts` — `CLASSIC` → không thuộc tính; `NATIONAL` → `national`; manifest `theme_color` theo theme.
- Playwright `site-theme.spec.ts` (desktop 1440 + mobile 390):
  - mặc định: `<html>` không có `data-site-theme`; computed `--color-primary` = `#EC1E24`; font Archivo.
  - `withSiteTheme('NATIONAL')`: có thuộc tính; `--color-primary` = `#DA251D`; `font-family` chứa "Be Vietnam Pro"; tiếng Việt có dấu hiện đủ (tiêu đề giải mẫu).
  - chụp ảnh trang chủ, giải, trận live, BXH ở cả hai theme vào `test-results/` để owner duyệt (không làm baseline pixel; site dữ liệu động).
  - 390 px không tràn ngang trên 4 route.
- `accessibility.spec.ts`: thêm lượt với theme mới → axe 0 vi phạm (18 route × vi/en × 2 viewport).
- Lighthouse 4 route bắt buộc với theme mới ≥ 85/90/95; kiểm CLS không tăng do đổi font.
- `test:print` 9/9 (bản in không đổi với A/B).

## Điều chỉnh sau QA theme A

Cold-load trên cùng build xác nhận CLASSIC không dịch chuyển, còn NATIONAL có CLS khoảng 0,267: font dự phòng làm badge hoặc tên giải đổi số hàng khi font thật tải xong. Regression trước sửa ghi nội dung dịch 31 px ở overview và 29,796875 px ở compact. Chỉ đổi fallback sang Arial không sửa được cả hai trường hợp.

Kế hoạch sửa đã được reviewer duyệt trước source: NATIONAL ở `@media screen and (max-width:767px)` dùng hai track `minmax(0,1fr) fit-content(40%)` cho tier/type, trạng thái ở hàng riêng; compact hero xếp tier và tên theo cột. Item có giới hạn chiều rộng và ngắt từ để nhãn dài đọc được. Giữ font options, CLASSIC, desktop và print. Source `event-hero.module.css` đã review hẹp **READY 9,5/10**; không lấy điểm review thay runtime.

Gate cuối bổ sung frozen-font regression vi/en tại 390/412 px, kiểm nhãn dài và Lighthouse bốn route ở cả hai theme, thêm tên giải dài. Giữ ngưỡng **85/90/95**, CLS **≤0,1**, và delta NATIONAL so CLASSIC **≤0,01** trên fixture chuẩn. Số dòng của mọi tiêu đề tùy ý không được coi là bất biến; kết luận theo đúng phạm vi đo. [Review source và test](reports/code-reviewer-261209-p05b-completion.md).

## Todo List
- [x] Owner chọn A “Quốc gia” trong phiên cook 2026-12-09
- [x] Checklist p05b + ghi giá trị hiện tại (`ui-consistency-checklist-p05b.md`; phần verifying giữ riêng đến gate cuối)
- [x] contrast-ratio, shadow token, site-themes + CSS sinh tự động (unit và build đạt)
- [x] Setting `site.theme`, `/site`, editor lựa chọn trong admin dùng registry hiện có (API 12/12 đạt)
- [x] Client: thuộc tính, font, viewport/manifest/offline (core 14/14, runtime 6/6 đã đạt; sửa mobile M2 đang kiểm lại trong gate cuối)
- Không áp dụng: sửa CSS cấu trúc riêng cho B/C; owner đã chọn A
- [x] Test unit, API, Playwright, axe, Lighthouse, print (`run20-final`: 10/10 steps exit 0; unit 40/40; API 12/12; build 8/8; Playwright 37 passed + 1 opt-in skip; axe 4/4; print 9/9; Lighthouse 9 reports, all 85/90/95 thresholds and CLS ≤0.001266)
- [x] Docs + `ui-consistency:verifying` (docs-manager update and independent final QA)

## Success Criteria
- Deploy với `site.theme` = CLASSIC: site giống hệt trước (Playwright + axe + print xanh).
- Bật theme mới ở `/settings`: site đổi giao diện không cần deploy (cache tag `/site` làm mới như các setting display khác); tắt lại về như cũ.
- axe 0 lỗi, Lighthouse đạt ngưỡng, không tràn ngang 390 px, tiếng Việt hiển thị đủ dấu.

## Risk Assessment
| Rủi ro | L×I | Giảm thiểu |
|---|---|---|
| Đổi font gây nhảy layout (CLS) và chữ rộng hơn (Lexend) làm tràn nút/ô nhánh | M×M | `next/font` có `adjustFontFallback`; kiểm 390 px và ô nhánh; A dùng Be Vietnam Pro độ rộng gần Archivo |
| Tải thêm font cho người xem CLASSIC | L×L | `preload: false`; font chỉ tải khi CSS theme dùng nó |
| Favicon/icon PWA vẫn đỏ `#EC1E24` khi bật A (`#DA251D`) | L×L | Gần như không phân biệt; nếu A thành mặc định lâu dài thì chạy lại `generate-brand-icons.mjs` ở phase sau |
| Màu viết trong TS (manifest, offline, viewport) lệch theme | M×L | Bước 7 đổi sang `themeTokens()`; unit test manifest |
| Cache: đổi setting nhưng trang cũ còn | L×M | Trang `private, no-store`; dữ liệu `/site` có tag và được làm mới khi lưu setting (như `logoStyle`) |
| C: sót chỗ `color: var(--color-surface)` → chữ tối trên panel tối | H×H (chỉ C) | Mới có lý do C là L; axe + rà grep trước khi bật |
| Admin vô tình đổi theo | L×M | Theme chỉ là CSS `[data-site-theme]` ở client; `antd-theme.ts` không đổi; test admin không đổi |
Rollback: đặt `site.theme` = CLASSIC (tức thì); revert commit nếu cần (không có dữ liệu).

## Security Considerations
Chỉ ADMIN sửa setting; giá trị là enum (zod), không có chuỗi CSS tùy ý đi vào trang → không có đường chèn CSS/XSS. Font tải qua `next/font` (tự host lúc build), không thêm nguồn ngoài vào CSP.

## Next Steps
Theme đã gộp/push `ed743f1f`. QA production-local và review bản sửa font Linux `a92000d9`/fixture forecast `6384f46a` đã đạt trên source cuối; theo CI tích hợp trên chính HEAD phát hành. Giữ lịch sử [run 48362898708 thất bại](https://github.com/nhonhoatran/wtt/actions/runs/48362898708); local pass không thay kết luận này. CLASSIC tiếp tục là mặc định; staging và thiết bị thật giữ gate riêng.

## Follow-up CI sau merge ngày 10/12

Client CI tái hiện vi/390: vị trí nội dung 388 → 372 px. Replay Linux với font fallback thật cho thấy metadata ngày/địa điểm đổi từ hai hàng thành một, đồng thời line box badge/stat thay đổi. Candidate giữ badge tối thiểu 40 px đã bị loại vì không sửa nguyên nhân.

Source được reviewer duyệt thay bằng `line-height:1.5` cho hero và metadata xếp cột, chỉ trong NATIONAL `screen` dưới 768 px. Linux replay trên trace thực đạt delta 0 px ở cả 390 và 412, nhãn dài vừa và không cắt; đây là chẩn đoán offline, tách khỏi QA ứng dụng production thật bên dưới và CI mới. Các assertion giữ nguyên. [Review](reports/code-reviewer-261210-ci-fixes.md), [debugger](reports/debugger-261210-ci-fixes.md), [PM hiện tại](reports/pm-261210-ci-follow-up.md).

QA source cuối đã hoàn tất qua `run04` + `run05-tail`, hash source đầu/cuối khớp source được review. `run04` đạt API 17/17, unit 40/40, typecheck/lint, build 8/8 và browser 37 đạt + 1 skip Lighthouse trùng có chủ ý, rồi dừng ở lỗi config module của diagnostic phụ trợ (`completed: false`). `run05-tail` sửa ngữ cảnh runner và hoàn tất diagnostic 8/8, 72 axe audit không vi phạm và print 9/9 trên cùng source, không rebuild/đổi mã sản phẩm. Có 16 ca font với delta 0 px và 9 Lighthouse report đạt performance 95–99, accessibility/SEO 100. [Tester cuối](reports/tester-261210-ci-fixes.md). Đây là QA local trong phạm vi bản sửa; chưa phải root suite/CI mới xanh. `run20-final` trong bảng dưới vẫn là bằng chứng local trước merge.

## Bằng chứng QA hiện có

Artifact dưới `F:/wtt-wt/v5-p05b/test-results/p05b-national-261209/`, không commit log hoặc ảnh.

| Phạm vi | Kết quả đã có | Giới hạn |
|---|---|---|
| Core và NATIONAL print route thật | `run13-expanded-core`: 14/14, vi/en, desktop/mobile; A4/A3 có kiểm tên đọc được | Trước sửa CSS mobile cuối; có rerun trong gate cuối |
| Legacy print | `run09-print`: 9/9 | Không thay NATIONAL print route thật |
| POINT polling, worker/cache/offline/recovery thật | `run11-runtime`: 6/6 | Đóng/mở controlled document trong cùng context để hoàn tất lifecycle worker |
| Axe NATIONAL | `run07-axe-print`: 72 trang, 0 vi phạm | Kiểm lại sau source cuối; không thay Lighthouse |
| Unit, typecheck, lint, build, API sau source cuối | `run20-final`: unit 40/40, typecheck/lint exit 0, build 8/8, API 12/12 | Đạt trên DB test riêng `kamito_tt_national_theme_261209_test`; không thay staging |
| Runtime, accessibility, print, Lighthouse | `run20-final`: Playwright 37 passed + 1 opt-in skip; axe 4/4; print 9/9; Lighthouse 9 reports, performance 97–100, accessibility/SEO 100, max CLS 0.0012659687, long-title CLS 0.000175907 | Đạt production-local; không xác nhận thiết bị thật hoặc production |

## Unresolved questions
1. A “Quốc gia” đã được chọn trong phiên; B/C không triển khai.
2. Có muốn theme mới thành mặc định sau giải đầu tiên không? Nếu có thì đổi favicon/icon PWA cùng lúc. Hiện giữ CLASSIC theo kế hoạch.
3. Có logo chính thức của liên đoàn (file vector, màu chuẩn) không? Nếu có, màu đỏ/vàng của A nên lấy theo logo đó ở lượt chỉnh thương hiệu sau.
