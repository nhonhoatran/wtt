# Phase 03 — All copy (client + admin) and wiring stubs (API modules, admin routes/tabs) (Wave 0)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-03-copy-and-wiring-stubs.md`
Runs concurrently with P01, P02. Uses only existing code: stubs are empty, copy is plain strings.

## File ownership (this phase only)
Client copy: `apps/client/src/i18n/{vi,en}.json`.
Admin copy (shared files, final owner = this phase until P15/P16): `apps/admin/src/i18n/vi.ts`, `apps/admin/src/api/write-warnings.ts`, `apps/admin/src/resources/audit-logs/{audit-log-labels.ts,audit-log-list.tsx}`, `apps/admin/src/pages/dashboard/{recent-activity-card.tsx,dashboard-types.ts}`.
Admin copy files handed to a W1 owner: create `apps/admin/src/resources/player-claims/player-claim-labels.ts` (→ P12), `apps/admin/src/pages/event-hub/online-registration-labels.ts` (→ P13).
Admin wiring (shared): `apps/admin/src/app.tsx`, `apps/admin/src/layout/menu-groups.ts`, `apps/admin/src/pages/event-hub/event-hub-page.tsx`, `apps/admin/src/pages/dashboard/dashboard-page.tsx`, `apps/admin/src/resources/events/event-form-sections.tsx`.
Admin stubs handed to W1: `apps/admin/src/resources/player-claims/player-claim-list.tsx` (→ P12), `apps/admin/src/pages/event-hub/online-registrations-tab.tsx` (→ P13), `apps/admin/src/pages/dashboard/online-requests-card.tsx` (→ P13), `apps/admin/src/resources/events/event-registration-window-field.tsx` (→ P13).
API wiring (shared): `apps/api/src/app.module.ts`, `apps/api/src/modules/public-auth/public-auth.module.ts`, `apps/api/src/modules/revalidation/route-tag-coverage.ts`, `apps/api/test/support/public-account-kit.ts`.
API module shells handed to W1: `apps/api/src/modules/public-account/claims/public-claims.module.ts` (→ P04), `apps/api/src/modules/public-account/registrations/public-registrations.module.ts` (→ P05), `apps/api/src/modules/online-registration-admin/claims/admin-player-claims.module.ts` (→ P06), `apps/api/src/modules/online-registration-admin/registrations/admin-registrations.module.ts` (→ P07).
Must not touch: `packages/**`, `public-auth-rate-limiter.service.ts` (P02), `public-account/common/**` (P02).

## Context Links
- Client copy style: `apps/client/src/i18n/vi.json` (`auth.*`), parity test `apps/client/tests/i18n-keys.test.ts`
- Admin: `apps/admin/src/{app.tsx:47-60,layout/menu-groups.ts,api/write-warnings.ts}`, `pages/event-hub/event-hub-page.tsx` (`HUB_TABS`), `pages/dashboard/dashboard-page.tsx`, `resources/audit-logs/audit-log-labels.ts`
- API: `apps/api/src/app.module.ts`, `public-auth/public-auth.module.ts`, `revalidation/route-tag-coverage.ts`, `apps/api/test/support/{public-auth-kit,auth-test-kit}.ts`

## Overview
Priority P1, blocks W1. Status: completed. Puts every file that two W1 phases would otherwise share behind this phase: copy, module registration, route/tab/menu registration, route-tag rules, shared API test kit.

## Requirements
### Client keys (vi primary, en mirror)
- `account.players.{title,intro,searchLabel,searchHint,searchButton,noResults,claimButton,claimSent,verifyHint,btcNote,empty,status.{PENDING,APPROVED,REJECTED,REVOKED,CANCELLED}}`
- `account.newProfile.{toggle,title,intro,fullNameLabel,genderLabel,genderMale,genderFemale,birthDateLabel,birthDateHint,clubLabel,clubHint,submit,sent,privacyNote,kindTag,submittedValues,fields.{fullName,gender,birthDate,club}}` — `toggle` "Không tìm thấy hồ sơ? Gửi thông tin VĐV mới"; `privacyNote` "Thông tin này chỉ BTC xem để tạo hồ sơ. Hồ sơ mới không công khai."; `birthDateHint` "Cần ngày sinh đầy đủ để xếp nhóm tuổi"; `fields.*` = zod field-error messages (vi/en).
- `account.registrations.{title,empty,byOther,cancel,cancelConfirm,cancelled,withdrawn,needsReview,btcNote,newCta,flashRegistered,flashReview,status.{PENDING,APPROVED,REJECTED,CANCELLED}}`
- `account.register.{metaTitle,title,closed,notYetOpen,noPlayers,subEventLabel,playerLabel,partnerLabel,partnerSearch,partnerHint,submit,drawLocked,backToEvent}`
- `account.errors.{PLAYER_NOT_FOUND,PLAYER_UNAVAILABLE,CLAIM_EXISTS,CLAIM_LIMIT,REGISTRATION_CLOSED,PLAYER_NOT_OWNED,ENTRY_INELIGIBLE,ALREADY_ENTERED,REGISTRATION_EXISTS,REGISTRATION_LIMIT,REGISTRATION_NOT_FOUND,REGISTRATION_NOT_PENDING,SUB_EVENT_NOT_FOUND,EVENT_NOT_FOUND,generic}`
- `event.registration.{cta,opensOn,closesOn,closed}` (`{date}` placeholders), `auth.signIn.continueToRegister`
Copy rules: generic, no eligibility detail ("BTC sẽ kiểm tra thêm điều kiện"), "VĐV", "BTC"; verify hint "BTC sẽ liên hệ qua email để xác minh trước khi duyệt". `account.players.status.APPROVED` / `REJECTED` wording must read right for both kinds ("Đã duyệt" / "Không được duyệt").
### Admin copy
- `audit-log-labels.ts`: actions `playerClaim.{create,approve,reject,revoke}`, `registration.{create,cancel,approve,reject}`; `actorType` union adds `'PUBLIC_USER'`. `audit-log-list.tsx` + `recent-activity-card.tsx` + `dashboard-types.ts`: PUBLIC_USER → "Người xem (tài khoản công khai)" + first 8 chars of actorId.
- `write-warnings.ts`: `ACCOUNT_NOTICE_DELAYED: 'Đã lưu. Email thông báo cho người xem sẽ gửi chậm'`.
- `vi.ts`: `player-claims.titles.list: 'Yêu cầu liên kết VĐV'`.
- `player-claim-labels.ts`: status labels/tones (PENDING Chờ duyệt, APPROVED Đã liên kết, REJECTED Từ chối, REVOKED Đã gỡ, CANCELLED Đã hủy), banner "Xác minh danh tính ngoài ứng dụng trước khi duyệt. Duyệt chỉ tạo liên kết, không bật hồ sơ công khai."; kind labels `CLAIM_EXISTING 'Nhận hồ sơ có sẵn'`, `NEW_PROFILE 'Hồ sơ mới'`; new-profile banner "Kiểm tra danh sách hồ sơ có thể trùng trước khi tạo. Hồ sơ mới tạo ở chế độ riêng tư (không công khai, noindex)."; action labels "Tạo hồ sơ & duyệt", "Liên kết hồ sơ này"; error messages `CLAIM_KIND_MISMATCH`, `ALREADY_LINKED` ("Tài khoản này đã liên kết hồ sơ đó; hãy từ chối yêu cầu"), `PLAYER_ALREADY_CLAIMED`, `PLAYER_UNAVAILABLE`, `CLAIM_NOT_PENDING`, `CLAIM_NOT_APPROVED`.
- `online-registration-labels.ts`: status labels/tones; flag labels `GENDER 'Giới tính không khớp'`, `MIXED_PAIR 'Đôi nam nữ chưa đúng'`, `AGE_UNKNOWN 'Thiếu năm sinh'`, `AGE_ABOVE 'Quá tuổi'`, `AGE_BELOW 'Chưa đủ tuổi'`, `CAPACITY 'Đã đủ suất'`; field labels "Ghi chú gửi người đăng ký (hiển thị trong email và trang tài khoản)", "Lý do ghi đè (nội bộ)".
### Admin wiring
- `app.tsx`: resource `{ name:'player-claims', list:'/player-claims', meta:{label:'Yêu cầu liên kết VĐV'} }` + route `<RequireAccess resource="players" action="update"><PlayerClaimList/></RequireAccess>`.
- `menu-groups.ts`: `MenuItemDef.action?: PermissionAction` (default `'list'` in the filter); item `player-claims` in the players group with `action:'update'`.
- `event-hub-page.tsx`: tab `{key:'online-registrations', label:'Đăng ký trực tuyến'}` rendering `<OnlineRegistrationsTab {...context}/>`, shown only when `canUpdate`.
- `dashboard-page.tsx`: render `<OnlineRequestsCard/>` (card hides itself without permission).
- `event-form-sections.tsx`: render `<RegistrationWindowField/>` in a new "Đăng ký trực tuyến" section.
- Stub signatures (W1 replaces bodies, keeps exports): `export function PlayerClaimList(): JSX.Element` (placeholder Result), `export function OnlineRegistrationsTab(props: HubTabContext)`, `export function OnlineRequestsCard()` (returns null), `export function RegistrationWindowField()` (returns null).
### API wiring
- 4 shells: `@Module({}) export class PublicClaimsModule {}`, `PublicRegistrationsModule`, `AdminPlayerClaimsModule`, `AdminRegistrationsModule`; all imported in `app.module.ts`.
- `PublicAuthModule`: `exports: [PublicSessionGuard, PUBLIC_AUTH_INSTANCE, PublicAuthRateLimiter, SsrInternalGuard]`.
- `ROUTE_TAG_RULES` (exact keys): `'POST /admin/player-claims/:id/approve': none('links a public account to a player; no public page shows account links')`, same reason for `/reject`, `/revoke` and `/link`; `'POST /admin/player-claims/:id/create-player': tags('player.create')` (creates a private Player through the players create path); `'POST /admin/registrations/:id/approve': tags('entry.create')`; `'POST /admin/registrations/:id/reject': none('pending registrations are never public')`. **Expected red until W1 ends:** `cache-tags-coverage.e2e-spec.ts` reports these as stale; it is excluded from W0/W1 per-phase checks and required at the W1→W2 gate.
- `public-account-kit.ts`: `PublicAccountKit.start()` (wraps `PublicAuthKit`), `visitor(label?)` → `{id, email, cookie}` via `createVerifiedUser`, `get(path, cookie, opts?)` / `post(path, body, cookie, opts?)` to `/api/v1/public/account/<path>` with SSR secret, `adminCookie()` (ADMIN via `AuthTestKit.createUser` + `signIn`), `operatorCookie()`, `close()`.

## Implementation Steps
1. Client keys vi + en.
2. Admin copy files + label files.
3. Admin stubs + wiring.
4. API shells + app.module + PublicAuthModule exports + route-tag rules + kit.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm typecheck && pnpm lint
pnpm --filter @kamito/client exec vitest run tests/i18n-keys.test.ts
pnpm --filter @kamito/admin test && pnpm --filter @kamito/admin build
pnpm --filter @kamito/api exec vitest run test/permission-coverage.e2e-spec.ts test/public-auth-isolation.e2e-spec.ts
```

## Todo List
- [x] Client keys
- [x] Admin copy + labels
- [x] Admin stubs + wiring
- [x] API shells, exports, rules, kit
- [x] Checks green (cache-tags-coverage excluded by design)

## Success Criteria
Typecheck/lint/admin build green; API boots; i18n parity green; admin shows empty "Đăng ký trực tuyến" tab and claims page placeholder for ADMIN only.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| W1 needs a new key/label in a shared file | M×L | Report to lead; P15 adds it in W2 (owns late client + admin copy fixes) |
| Stub signature drift | L×M | Signatures fixed above; W1 owners keep exports |

## Security Considerations
Menu/route gating is UI-only; API enforces permissions (P06/P07).

## Next Steps
Unblocks P04–P13. Rollback: revert (stubs render nothing).
