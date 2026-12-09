# Phase 09a — Trang quản trị hiển thị được tiếng Anh (P3, lane A)

**Status:** merged/pushed into main `9193c5aa` (cook 2026-12-09; review 8/10, đã sửa M1–M3 theo `reports/code-reviewer-261209-p09a.md`; gate xanh; merge/push verified 2026-12-09) · **Priority:** P3 · **Size:** M (~1,5 ngày, 1 dev) · **Migration:** không

Cook: `/ck:cook --auto F:/wtt/plans/261204-1108-vttf-boss-feedback-priorities/phase-09a-admin-english-locale.md`
Worktree `F:/wtt-wt/p09a`, branch `v9/p09a` từ `main` mới nhất (sau khi `v8/int` đã gộp). Chạy song song lane B (ELO), C (trường `sport`), D (05b theme): xem "Đụng file với lane khác".

## Context Links
- Gap analysis dòng **B9** "Song ngữ VI/EN": client đủ vi/en, "Admin chỉ tiếng Việt" ([gap analysis](reports/gap-analysis-261204-boss-notes-vs-code.md)); plan.md dòng P3 "admin EN".
- Nguyên tắc: [plan.md](plan.md) (không xóa code, công tắc mặc định = hiện tại, AppSetting có audit) · [decisions.md](decisions.md).
- Code hiện có: `apps/admin/src/i18n/vi.ts` (từ điển Refine 51 key + `i18nProvider` cố định `vi`), `apps/admin/src/app.tsx` (`ConfigProvider locale={viVN}`, `dayjs.locale('vi')`), `apps/admin/src/components/stored-choice.ts`, `apps/admin/src/providers/current-user.ts` (`/auth/me` đã trả `siteName`, `logoStyle`), `apps/api/src/modules/auth/auth.service.ts:30` (`me()`).
- Mẫu song ngữ của client: `apps/client/src/i18n/{locales.ts,vi.json,en.json}`, `components/layout/locale-switcher.tsx` (nhãn chuyển ngôn ngữ ghi bằng chính ngôn ngữ đích: `nav.switchTo` = "English" / "Tiếng Việt").
- Setting: `packages/shared/src/app-setting-definition.ts` (`APP_SETTING_GROUPS`, `defineAppSetting`), `app-setting-registry.ts`; test `packages/shared/src/payment-settings.test.ts` khẳng định nhóm **cuối** là `payments`.
- UI checklist: [ui-consistency-checklist-p09a.md](ui-consistency-checklist-p09a.md) (đọc trước khi viết UI).

## Overview
Thêm hạ tầng song ngữ nhỏ cho admin (không thêm thư viện), một công tắc toàn cục và mục chọn ngôn ngữ trong menu tài khoản. Lượt đầu dịch phần khung (menu, header, breadcrumb, đăng nhập, đổi mật khẩu, nút và thông báo chung, trang Cài đặt phần khung) và 2 trang dùng nhiều nhất (Tổng quan, danh sách Giải đấu). Các màn còn lại vẫn tiếng Việt và được dịch dần theo cùng cách.

## Hiện trạng (đo 2026-12-09 trên `main` b9aecec)
- Admin không có thư viện i18n. Chữ tiếng Việt viết thẳng trong component. Chỉ `i18n/vi.ts` đi qua `i18nProvider` của Refine (chữ do Refine/antd tự vẽ: nút Thêm/Lưu, thông báo tạo/sửa/xóa).
- 446 file `.ts/.tsx`; **361 file / 2.959 dòng** có chữ tiếng Việt có dấu. Lớn nhất: `pages/event-hub` 876 dòng/117 file, `pages/results` 280/47, `pages/ranking` 240/30, `resources/audit-logs` 141, `components` 137, `resources/players` 133.
- Nhãn và mô tả của ~100 setting nằm trong `packages/shared` (API trả về), lỗi nghiệp vụ API cũng là tiếng Việt.
- Phạm vi lượt này ≈ 340 dòng (~12%): layout 50, components chung ~60, Refine 51, đăng nhập/đổi mật khẩu/role home/auth-provider/http ~40, Cài đặt (khung) ~57, Tổng quan 60, danh sách Giải đấu ~25.

## Key Insights
- **Không cần thư viện.** Client cũng chỉ dùng JSON + hàm chọn chuỗi. Admin là SPA, đổi ngôn ngữ không cần đổi URL. Một store nhỏ (`useSyncExternalStore`) + object chữ có kiểu là đủ; TypeScript bắt thiếu key EN lúc typecheck.
- **Code ngoài React cũng cần chữ** (`http-client.ts`, `auth-provider.ts`, `api-problem.ts`): store có `getAdminLocale()` đọc được ở mọi nơi.
- **Giữ nguyên hằng tiếng Việt đang có** (`MENU_GROUPS`, `ROLE_LABELS`, `SHELL_LABELS`, `REASON_MESSAGES`, `BRAND_TAGLINE`, `vi`, `i18nProvider`): chúng là vế `vi`; chỉ thêm vế `en` bên cạnh. Test cũ (`home-kind`, `build-breadcrumb`, `request-foundation-session`) giữ nguyên.
- **Cờ đi qua `/auth/me`**, giống `logoStyle` (01b): không cần route mới, không cần quyền `settings` để đọc.
- **Trang đăng nhập chạy trước `/auth/me`** nên chỉ biết lựa chọn đã lưu trên trình duyệt. Khi `/auth/me` báo cờ tắt, store xóa lựa chọn và về `vi`.
- **antd và dayjs có locale toàn cục**: đổi sang EN thì DatePicker, Pagination, Popconfirm OK/Cancel… đổi theo, kể cả ở màn chưa dịch (trộn ngôn ngữ, chấp nhận ở MVP; xem Risks).
- `APP_SETTING_GROUPS`: chèn nhóm mới **trước** `payments` để test "nhóm cuối là payments" vẫn đúng.

## Switch
| Key | Kiểu / mặc định | Nhóm (`/settings`) | Đọc ở | Tác dụng |
|---|---|---|---|---|
| `admin.englishEnabled` | boolean, **false** | `adminUi` "Giao diện quản trị" (mới) | API `GET /auth/me` → `adminEnglishEnabled` → admin `AuthGate` → store | false: admin y như hôm nay (không có mục chọn ngôn ngữ, luôn `vi`, xóa lựa chọn đã lưu). true: menu tài khoản có mục "English"/"Tiếng Việt"; mỗi trình duyệt tự chọn, mặc định vẫn `vi` |

Label: "Cho chọn tiếng Anh ở trang quản trị". Mô tả: "Bật thì menu tài khoản có mục English để từng người đổi giao diện quản trị sang tiếng Anh (nhớ trên trình duyệt đó). Màn chưa dịch vẫn hiện tiếng Việt. Tắt thì mọi người về tiếng Việt ở lần tải trang kế tiếp." Sửa setting đi qua `PUT /admin/settings/:key` có sẵn nên đã có audit.

## Requirements
- F1 Store `vi | en`: đọc/ghi `localStorage` key `kamito.admin.locale` qua `stored-choice.ts`; giá trị lạ bị bỏ; `setAdminLocale` cập nhật `document.documentElement.lang`, `dayjs.locale`, báo React re-render.
- F2 Cờ: `AuthGate` gọi `applyAdminEnglishFlag(user.adminEnglishEnabled === true)`; thiếu field (API cũ, fixture test cũ) coi như false.
- F3 Refine: provider mới dùng `vi` (giữ nguyên) + `en` (mới, đủ 51 key), `getLocale`/`changeLocale` theo store. antd: `viVN`/`enUS` theo store.
- F4 Mục chọn ngôn ngữ trong dropdown tài khoản ở header (chỉ khi cờ bật), đứng trước "Đổi mật khẩu"; nhãn ghi bằng ngôn ngữ đích, có `lang`.
- F5 Dịch theo phạm vi ở "Related Code Files". Tiêu đề tab trình duyệt dùng `siteName[locale]`.
- F6 Không dịch (để lượt sau): nhãn/mô tả từng setting, thông điệp lỗi API, các màn khác (event hub, nhập tỷ số, xếp hạng, VĐV, nội dung, nhật ký, trọng tài, bốc thăm).
- NF: không thêm dependency; mỗi file < 200 dòng, tên kebab-case; vế `vi` giữ đúng từng ký tự như hiện tại; cờ tắt thì DOM và text giống hệt hôm nay.

## Architecture
```
AppSetting admin.englishEnabled ──► AuthService.me() ──► GET /auth/me {adminEnglishEnabled}
                                                              │
localStorage kamito.admin.locale ──► admin-locale-store ◄── AuthGate.applyAdminEnglishFlag(flag)
                                      │ getAdminLocale()  → http-client, auth-provider, api-problem
                                      │ useAdminLocale()  → AdminLocaleConfig (antd locale), Refine provider, useCopy(copy)
                                      └ setAdminLocale()  ← mục "English/Tiếng Việt" trong admin-header
```
Object chữ: `defineCopy({ vi: {...}, en: {...} })` (kiểu `en` phải có đủ key của `vi`; giá trị là chuỗi hoặc hàm trả chuỗi). Component gọi `const t = useCopy(LOGIN_COPY)`; code ngoài React gọi `pickCopy(COPY)`. Menu: `localizeMenuGroups(groups, locale)` thay `label` theo `key` từ `MENU_LABELS_EN`; thiếu key thì giữ nhãn VI.

## Related Code Files
**Tạo** (`apps/admin/src` trừ khi ghi khác)
- `packages/shared/src/admin-ui-settings.ts`, `packages/shared/src/admin-ui-settings.test.ts`
- `i18n/admin-locale-store.ts` (store + `useAdminLocale`), `i18n/define-copy.ts` (`defineCopy`, `useCopy`, `pickCopy`), `i18n/en.ts` (từ điển Refine EN), `i18n/admin-i18n-provider.ts`, `i18n/admin-locale-config.tsx` (ConfigProvider theo locale)
- `layout/menu-labels-en.ts` (`MENU_LABELS_EN`, `ROLE_LABELS_EN`, `SHELL_LABELS_EN`, `localizeMenuGroups`), `layout/shell-copy.ts`, `layout/admin-locale-menu-item.tsx`
- `components/common-copy.ts`, `api/request-copy.ts`, `pages/login-copy.ts` (đăng nhập, đổi mật khẩu, auth-provider, role home), `pages/settings-copy.ts` (khung Cài đặt + `SETTING_GROUP_LABELS_EN`), `pages/dashboard/dashboard-copy.ts`, `resources/events/event-list-copy.ts`
- `apps/admin/test/admin-locale.test.mjs`, `apps/admin/test/browser/admin-locale-switch.browser.mjs`

**Sửa**
- `packages/shared/src/app-setting-definition.ts` (thêm nhóm `adminUi` ngay trước `payments`), `packages/shared/src/app-setting-registry.ts` (spread `adminUiSettings`)
- `apps/api/src/modules/auth/auth.service.ts` (`me()` thêm `adminEnglishEnabled`), `apps/api/test/auth.e2e-spec.ts` (danh sách key dòng 31 + case cờ bật)
- `app.tsx` (ConfigProvider → `AdminLocaleConfig`, `i18nProvider` → provider mới; `dayjs.locale('vi')` giữ làm giá trị đầu), `i18n/vi.ts` (chỉ thêm `export` cho `interpolate`)
- `providers/current-user.ts` (field `adminEnglishEnabled?: boolean`), `providers/auth-provider.ts`, `components/auth-gate.tsx`
- `layout/admin-header.tsx`, `admin-layout.tsx`, `admin-sider.tsx`, `admin-breadcrumb.tsx`, `offline-banner.tsx`
- `components/load-error.tsx`, `require-access.tsx`, `list-filter-bar.tsx`, `active-filter-chips.tsx`, `confirm-action-button.tsx`, `re-login-modal.tsx`, `step-up-modal.tsx`
- `api/http-client.ts`, `api/api-problem.ts`, `api/use-api-mutation.ts`
- `pages/login-page.tsx`, `change-password-page.tsx`, `role-home-page.tsx`, `settings-page.tsx`, `settings-field.tsx`, `settings-editors/setting-value-editors.tsx`
- `pages/dashboard/{dashboard-page,live-events-card,pending-matches-table,quick-actions-card,recent-activity-card,online-requests-card,failed-jobs-card}.tsx`, `pending-match-status.ts`, `job-queue-labels.ts`
- `resources/events/event-list.tsx`, `event-list-columns.tsx`, `event-labels.ts` (chỉ thêm map EN cho trạng thái/công bố)
- Docs: `docs/auth-and-rbac.md` (bảng setting), `docs/code-standards.md` (mục ngắn "Chữ song ngữ ở admin"), `docs/project-changelog.md` (append)

**Xóa:** không.

## Implementation Steps
1. Đọc checklist p09a. Tạo worktree, chạy `pnpm install`, ghi baseline: `pnpm --filter @kamito/admin test`, `typecheck`.
2. Shared: tạo `admin-ui-settings.ts` (key/label/mô tả ở mục Switch, `editor: { kind: 'boolean' }`, `schema: z.boolean()`), thêm nhóm `{ key: 'adminUi', label: 'Giao diện quản trị' }` trước `payments`, spread vào registry. Test: mặc định false, nhóm có trong danh sách, nhóm cuối vẫn `payments`.
3. API: `me()` đọc thêm setting trong cùng `Promise.all`; e2e: thêm `adminEnglishEnabled` vào danh sách key, case PUT setting = true rồi `/auth/me` trả true.
4. Admin hạ tầng: store, `define-copy`, `en.ts` (đủ key của `vi`), provider Refine, `AdminLocaleConfig`; sửa `app.tsx`, `current-user.ts`, `auth-gate.tsx`.
5. Shell: `menu-labels-en.ts` + `localizeMenuGroups` dùng trong `admin-layout`/sider/breadcrumb; `ROLE_LABELS` qua map EN ở header; mục chọn ngôn ngữ (checklist dòng 2–3); tiêu đề tab.
6. Chữ chung: components, `api/*`, auth-provider (đăng nhập sai, khóa tạm).
7. Trang: login, đổi mật khẩu, role home, Cài đặt (khung, nhãn nhóm qua `SETTING_GROUP_LABELS_EN`, Bật/Tắt, Mặc định, Khôi phục mặc định), Tổng quan, danh sách Giải đấu. Chữ EN theo bảng thuật ngữ trong checklist.
8. Test (mục Success Criteria), rồi `ui-consistency:verifying` theo checklist, ở 1440 và 360 px.
9. Docs + changelog. Review (`code-reviewer`). Không commit lên main, không push khi chưa hỏi.

## Todo
- [x] Setting + nhóm + test shared
- [x] `/auth/me` + e2e
- [x] Store, copy helper, Refine EN, antd/dayjs locale
- [x] Shell + mục chọn ngôn ngữ
- [x] Components chung + api + auth-provider
- [x] Login, đổi mật khẩu, role home, Cài đặt, Tổng quan, Giải đấu
- [x] Unit + browser spec mới; suite admin bị ảnh hưởng xanh
- [x] Verify checklist, docs, review

## Success Criteria
- Cờ tắt (mặc định): không có mục ngôn ngữ; `html[lang=vi]`; các browser spec admin hiện có xanh, không sửa assertion nào.
- Cờ bật, chọn English: menu, header, breadcrumb, Tổng quan, danh sách Giải đấu, khung Cài đặt, nút Refine, phân trang antd là tiếng Anh; `html[lang=en]`; tải lại trang vẫn EN; đăng xuất → trang đăng nhập EN.
- Đang EN, admin tắt cờ → lần `/auth/me` kế tiếp về VI và xóa `kamito.admin.locale`.
- 360×640: header không tràn ngang với cả hai ngôn ngữ (chữ EN dài hơn).
- Lệnh (env test đặt sẵn: `: "${PHASE_TEST_ENV:?}" && set -a && . "$PHASE_TEST_ENV" && set +a`, DB phải đuôi `_test`):
  - `pnpm --filter @kamito/shared test`, `pnpm --filter @kamito/admin test` (thêm `admin-locale.test.mjs`: store bỏ giá trị lạ, cờ tắt ép `vi`, mọi `key` trong `MENU_GROUPS` có trong `MENU_LABELS_EN`, mọi key `vi.ts` có trong `en.ts`, không chuỗi EN rỗng)
  - `pnpm --filter @kamito/api exec vitest run test/auth.e2e-spec.ts`
  - `node --test --test-concurrency=1 apps/admin/test/browser/admin-locale-switch.browser.mjs` + bị ảnh hưởng: `failed-jobs-card`, `request-foundation*`, `shared-ui-parts`, `registration-payment-settings`, `umpire-phone-fit` (antd locale), `draw-reveal*`
  - `pnpm lint`, `pnpm typecheck`, `pnpm --filter @kamito/admin exec vite build`. Full `pnpm test:admin-browser` một lần trước khi gộp main (tiered gate).

## Risks
| Rủi ro | Khả năng × Ảnh hưởng | Giảm thiểu |
|---|---|---|
| Đổi chữ VI lúc chuyển vào object copy | Thấp × Cao (test/hướng dẫn dựa trên chữ) | Copy nguyên chuỗi; browser spec cũ không sửa assertion; review diff chuỗi |
| Trộn ngôn ngữ ở màn chưa dịch (antd EN, nội dung VI), cả trang trọng tài | Cao × Thấp | Mặc định tắt; mô tả setting nói rõ; trọng tài không bị ép EN (lựa chọn theo trình duyệt) |
| Lane khác thêm mục menu mới không có nhãn EN | Trung bình × Thấp | `localizeMenuGroups` giữ nhãn VI; unit test báo thiếu key |
| Trang đăng nhập hiện EN sau khi cờ đã tắt (trước khi đăng nhập lại) | Thấp × Thấp | Chấp nhận; sau `/auth/me` về VI |
| Conflict file với lane B/C/D | Trung bình × Trung bình | Danh sách file bên dưới; gộp 09a sau cùng hoặc rebase |

**Rollback:** tắt `admin.englishEnabled` (tức thì, không deploy). Code: revert merge commit; không migration; dòng AppSetting còn lại vô hại (key không có trong registry thì bị bỏ qua).

## Security
- Chỉ ADMIN sửa được setting (quyền `settings`), có audit sẵn. `/auth/me` chỉ thêm 1 boolean.
- Giá trị `localStorage` kiểm bằng `isAdminLocale`; không render HTML từ chuỗi dịch (không `dangerouslySetInnerHTML`).

## Đụng file với lane khác
`packages/shared/src/app-setting-definition.ts` + `app-setting-registry.ts` (lane B/C/D nếu thêm setting), `apps/admin/src/app.tsx` + `layout/menu-groups.ts` (lane B/C nếu thêm route/menu; 09a **không sửa** `menu-groups.ts`), `resources/events/event-list*.tsx`/`event-labels.ts` (lane C nếu thêm cột `sport`), `apps/api/src/modules/auth/auth.service.ts`, `apps/api/test/auth.e2e-spec.ts`, `docs/project-changelog.md` (append). Thứ tự đề xuất: 09a gộp sau B/C/D.

## Điểm cần quyết (planner đề xuất; lead chọn)
| # | Câu hỏi | Đề xuất | Phương án khác và hệ quả |
|---|---|---|---|
| DP1 | Cơ chế chữ | Object copy có kiểu + store nhỏ, không thư viện | i18next: +2 dep, key dạng chuỗi không bị typecheck. Dùng chữ VI làm key: diff nhỏ hơn nhưng sửa chữ VI làm mất bản EN mà không ai biết |
| DP2 | Công tắc | `admin.englishEnabled` (false) mở mục chọn, từng người tự chọn | `admin.defaultLocale` vi/en toàn cục: ép mọi người cùng một ngôn ngữ, kể cả trọng tài |
| DP3 | Lưu lựa chọn | `localStorage` theo trình duyệt | Cột trên `User`: cần migration + API ghi; theo người qua mọi máy |
| DP4 | Chỗ đặt mục chọn | Dropdown tài khoản | `Segmented` VI/EN trên header: dễ thấy hơn, nhưng thêm phần tử vào header 360 px |
| DP5 | Trang đăng nhập | Theo lựa chọn đã lưu, không có switch | Luôn VI (đơn giản hơn nữa); hoặc thêm switch trên trang (lộ tính năng khi cờ tắt, vì trước đăng nhập chưa đọc được cờ) |
| DP6 | Nhóm setting | Nhóm mới `adminUi` trước `payments` | Đặt vào nhóm `list` "Danh sách": không sửa `APP_SETTING_GROUPS`, bớt 1 file đụng lane khác, nhưng sai nghĩa nhóm |
| DP7 | Trang dịch lượt đầu | Tổng quan + danh sách Giải đấu | Thay Giải đấu bằng Nhập tỷ số (`pages/results`, 280 dòng/47 file, ~+0,5 ngày), hữu ích nếu trọng tài nước ngoài dùng; tránh được đụng lane C ở `event-list*` |
| DP8 | Nhãn/mô tả setting, lỗi API | Để tiếng Việt ở lượt này | Thêm `labelEn?/descriptionEn?` (~200 chuỗi, ~0,5–1 ngày); map lỗi theo `code` |
| DP9 | Màn chưa dịch khi chọn EN | Hiện tiếng Việt như cũ (antd theo EN) | Giữ antd VI ở route ngoài phạm vi: thêm logic theo route, YAGNI |
| DP10 | "Giải đấu" tiếng Anh | "Tournaments", "Nội dung" = "Events" (đúng thuật ngữ ITTF) | "Events" như client `nav.events`: khớp site công khai nhưng trùng chữ với "Nội dung" trong admin |

## Next Steps
- Lượt sau (mỗi lượt ~0,5–1 ngày, cùng cách): nhập tỷ số (`pages/results`), event hub theo tab, xếp hạng, VĐV, danh mục, nội dung, nhật ký, trọng tài, bốc thăm.
- Setting song ngữ: thêm `labelEn?`/`descriptionEn?` tùy chọn vào `AppSettingDefinition`. Lỗi API: map theo `code` ở admin.
