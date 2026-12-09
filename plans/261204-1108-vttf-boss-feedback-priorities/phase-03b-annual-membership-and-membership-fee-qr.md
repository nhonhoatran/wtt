# Phase 03b — Annual membership and membership-fee VietQR (Wave V3, group V3-A)

**Status: merged into main `e7870f5` (2026-12-08); V3/V4 integration gate GREEN (`tester-261207-v34-integration-gate.md`), subsequent V5/V8/V9 regression recorded** (03b review 7.5 → 8 after fix round 1; fix round 2 on 37e7c74) · **Schema migration: YES** (additive: enum `MembershipStatus`, table `Membership`)
Cook: `/ck:cook --parallel f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-03b-annual-membership-and-membership-fee-qr.md`
Blocked by: 03a steps 1–2 committed (schema lane: `players-and-entries.prisma`, migrations) and 03a's edit of `player-merge.service.ts` / `audit-log-labels.ts` committed (hot files). Otherwise parallel with 03a.

## Context Links
- Plan D3 (calendar year, PENDING|PAID|WAIVED, distinct memo prefix), core rules; gap analysis C2, C3.
- Docs: `docs/registration-payments.md` (manual confirm, VietQR, codes, admin/visitor UI, rollback format), `docs/online-registration.md` (visitor API, claims), `docs/auth-and-rbac.md` (matrix, `/settings`, audit).
- Code: `packages/shared/src/{registration-payment.ts:11 PAYMENT_CODE_PREFIX, vietqr-payload.ts, payment-settings.ts, app-setting-definition.ts (APP_SETTING_GROUPS), app-setting-registry.ts, public-account-contract.ts (PUBLIC_ACCOUNT_ROUTES)}`; `apps/api/src/modules/public-account/registrations/{registration-payment-code.ts, registration-payment-view.ts, registration-payment-context.service.ts}`; `apps/api/src/modules/online-registration-admin/registrations/registrations-query.service.ts:38`; `apps/admin/src/pages/event-hub/online-registration-labels.ts:139` (`CODE_IN_TEXT`); `apps/client/src/components/account/{payment-qr.tsx, registration-payment-panel.tsx}`; `apps/client/src/app/[locale]/account/page.tsx`; `apps/api/src/modules/public-auth/public-auth-rate-limiter.service.ts` (`enforceUser('account-write')`); `apps/api/src/modules/players/player-merge.service.ts`.

## Overview
Priority P1 · Effort ~2.5 d. One row per (player, calendar year). BTC marks paid / waived by hand (same model as registration payments: no bank webhook). A visitor who owns a player (APPROVED claim) sees the year's status and, while unpaid, a VietQR with a membership code. The registration memo prefix becomes a setting with identical default output.

## Key Insights
- Registration payments already prove the manual flow; reuse `buildVietQrPayload`, `bankAccountFrom`, `formatVnd`, `payment-qr.tsx`, the code alphabet. No webhook, no new payment provider (YAGNI).
- Distinct memo: membership code = `{prefix}HV{6 chars}` (11 chars with `KMT`) vs registration `{prefix}{6}` (9 chars) → lengths never collide, a statement line is unambiguous, ≤ 25 VietQR chars.
- Status is **stored** here (unlike registrations) because WAIVED is a BTC decision, not derivable.
- "No row" = not paid yet (display "Chưa đóng"); a row is created when BTC acts or the visitor asks for a QR (amount snapshot from `membership.feeVnd` at that moment).
- Prefix setting: old codes keep their stored prefix (unique column); search matches the stored full code, so changing the prefix never orphans a code.

## Requirements
- `Membership` unique `(playerId, year)`; `amountVnd` 0–50 000 000; `PAID ⇔ paidAt NOT NULL`; `confirmedById` set for PAID/WAIVED; WAIVED needs `note` (3–500 chars); year 2000–2100.
- Settings: new group `membership` "Hội viên"; `membership.feeVnd` (number 0–50 000 000, default 0 = no QR offered); `payment.memoPrefix` (group `payments`, text, `^[A-Z0-9]{2,6}$`, default `'KMT'`).
- Default output identical: with `payment.memoPrefix='KMT'` registration codes, `normalizePaymentCode`, admin paste extraction behave exactly as today (existing tests unchanged).
- Admin (ADMIN only, `players.update`): list per year with status filter `PAID|WAIVED|PENDING|NONE`, search name/code, membership-code search (paste a bank line → first code); actions mark paid (date default today), waive (note required), undo (→ PENDING), bulk mark paid/waive ≤ 200 players.
- Visitor: section "Hội viên" on `/account` per owned player: year (current year, `Asia/Ho_Chi_Minh` via `event.defaultTimezone` setting), status pill, amount, and while not PAID/WAIVED a button "Lấy mã chuyển khoản" → QR + bank card + code. Hidden when `membership.feeVnd = 0` and no row exists. If V1 1c landed, the whole `/account` already follows `publicAccounts.enabled`.

## Architecture
```
Admin ─▶ /admin/memberships* ─▶ MembershipsService (tx, row lock by (playerId,year) via upsert) ─▶ audit membership.*
Visitor ─▶ GET /public/account/memberships ─▶ owned players (APPROVED claims) ─▶ year rows ─▶ view {status, transfer|null}
        ─▶ POST /public/account/memberships/:playerId/payment-code (account-write limiter) ─▶ create PENDING + code (idempotent)
Code: allocateMembershipCode(tx, prefix) ─ same loop as allocatePaymentCode, checks Membership.paymentCode
```
Schema (`packages/db/prisma/schema/memberships.prisma`, new):
```prisma
enum MembershipStatus { PENDING PAID WAIVED }
// One row per player and calendar year (D3). No row = not paid.
model Membership {
  id String @id @default(uuid())
  playerId String
  player Player @relation(fields: [playerId], references: [id], onDelete: Restrict)
  year Int
  status MembershipStatus @default(PENDING)
  amountVnd Int            // snapshot of membership.feeVnd when the row was created
  paidAt DateTime?
  paymentCode String? @unique
  note String?
  confirmedById String?    // admin user id, plain like Match.officialById
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@unique([playerId, year])
  @@index([year, status])
}
```
SQL CHECKs: `Membership_year_check`, `Membership_amount_check`, `Membership_paid_shape_check` (`("status"::text='PAID') = ("paidAt" IS NOT NULL)`), `Membership_confirmed_check` (`"status"::text='PENDING' OR "confirmedById" IS NOT NULL`), `Membership_waive_note_check` (`"status"::text<>'WAIVED' OR length(trim("note")) >= 3`).

## Related Code Files
- **Create:** `packages/db/prisma/schema/memberships.prisma`; migration `<ts>_add_memberships/migration.sql`; `packages/shared/src/{membership.ts, membership-settings.ts}` (+ tests); `apps/api/src/modules/memberships/{memberships.module.ts, admin-memberships.controller.ts, memberships.service.ts, memberships-query.service.ts, membership-dtos.ts, membership-code.ts}`; `apps/api/src/modules/public-account/memberships/{public-memberships.controller.ts, account-memberships.service.ts, public-memberships.module.ts}`; `apps/api/test/{memberships.e2e-spec.ts, public-account-memberships.e2e-spec.ts}`; `apps/admin/src/resources/memberships/{membership-list.tsx, membership-actions.tsx, membership-labels.ts}`; `apps/client/src/components/account/my-membership-section.tsx`; `scripts/rehearse-v3b-rollback.mjs`
- **Modify:** `players-and-entries.prisma` (back-relation `memberships Membership[]`); `packages/shared/src/{registration-payment.ts, payment-settings.ts, app-setting-definition.ts (group), app-setting-registry.ts, public-account-contract.ts, public-account-views.ts, index.ts}`; `apps/api/src/app.module.ts`; `public-account/registrations/{registration-payment-code.ts, registration-submit.service.ts (pass prefix)}`; `registrations-query.service.ts` (+ its list response adds `paymentCodePrefix`); `apps/api/src/modules/players/{player-merge.service.ts, player-merge-preview.ts}`; `apps/admin/src/{app.tsx, layout/menu-groups.ts, pages/event-hub/online-registration-labels.ts, pages/event-hub/registration-code-search.tsx, resources/audit-logs/audit-log-labels.ts}`; `apps/client/src/{app/[locale]/account/page.tsx, i18n/vi.json, i18n/en.json, lib/public-account/{account-loaders.ts, public-account-api.ts}}` (+ new `lib/public-account/membership-actions.ts`, modelled on `receipt-actions.ts`)
- **Delete:** none (`PAYMENT_CODE_PREFIX` stays exported as the default)
- **Must not touch:** identity/import files (03a), `entry-eligibility*` (03c), schedule/match files (V4).

## Implementation Steps
1. **ui-consistency:finding-patterns** for admin list+actions (compare `online-registrations-tab.tsx`, `registration-payment-actions.tsx`) and `/account` sections (`my-registrations-section.tsx`, `registration-payment-panel.tsx`).
2. Schema + migration + CHECKs + rollback comment; apply on `_test`; rehearse rollback in a transaction with PAID+WAIVED rows.
3. Shared `membership.ts`: `MEMBERSHIP_STATUSES`, `MEMBERSHIP_CODE_TAG='HV'`, `membershipYearOf(startDate)` (= `getUTCFullYear()` of the DATE column), `currentMembershipYear(now, tz)` (Intl year in tz), `normalizeMembershipCode(input, prefix)`, `isMembershipValid(status)` (PAID|WAIVED). `membership-settings.ts`: `membership.feeVnd` (03c appends `requiredForEntry` to this same file).
4. Prefix: `paymentSettings.memoPrefix`; `normalizePaymentCode(input, prefix = PAYMENT_CODE_PREFIX)` (accepts body, `prefix+body`, or any stored-shape full code `^[A-Z0-9]{2,6}[alphabet]{6}$` as typed); `generatePaymentCode(prefix)` + `allocatePaymentCode(tx, prefix)`; submit service reads the setting once per request. Admin `paymentCodeFromText(text, prefix = PAYMENT_CODE_PREFIX)` with prefix from the list response.
5. Admin API (`players.update` on every route): `GET /admin/memberships?year&filter[status]&q&filter[code]` (players `isActive`, not merged, LEFT JOIN year row; status `NONE` when absent; paginated with `parsePaginationQuery`); `POST /admin/memberships/paid` `{playerId, year, paidAt?, note?}`; `POST /admin/memberships/waive` `{playerId, year, note}`; `POST /admin/memberships/undo` `{playerId, year}`; `POST /admin/memberships/bulk` `{year, playerIds≤200, action:'PAID'|'WAIVED', note?}`. Upsert inside tx; amount snapshot = row's existing amount or current setting; idempotent (same status → 200, no audit). Audit `membership.paid|waive|undo` `{playerId, year, amountVnd}`. 409 `PLAYER_MERGED` for merged ids.
6. Visitor API (`@PublicAccountRoute()`, `no-store`): `GET memberships` → `PublicMembershipView[] {player brief, year, status:'NONE'|status, amountVnd, paidAt, transfer|null}`; transfer only when not PAID/WAIVED, fee/amount > 0 and bank configured; `POST memberships/:playerId/payment-code` → `enforceUser('account-write')`, ownership check (APPROVED claim) else 404, fee 0 → 409 `PAYMENT_NOT_REQUIRED`, bank missing → 409 `PAYMENT_UNAVAILABLE`, creates PENDING + code once (unique `(playerId,year)` race → re-read); audit actorType PUBLIC_USER `membership.code.create`.
7. Merge: source rows move to target; same year on both → 409 `MEMBERSHIP_CONFLICT` "Hai hồ sơ cùng có hội viên năm {year}; xử lý trước khi gộp"; preview lists years moved.
8. Admin UI: route `/memberships` (`RequireAccess resource="players" action="update"`), menu "Hội viên" in the players group; year `Select` (current ±2), status filter, search, code search box (reuse `registration-code-search.tsx` behaviour), table: Mã VĐV, Họ tên, Trạng thái (Tag: Đã đóng green / Miễn blue / Chờ đóng gold / Chưa đóng default), Số tiền, Ngày đóng, Ghi chú, actions (Đã nhận tiền / Miễn phí / Hoàn tác, each with confirm); row selection → bulk bar. Audit labels: "Xác nhận phí hội viên", "Miễn phí hội viên", "Hoàn tác phí hội viên", "Tạo mã chuyển khoản hội viên".
9. Client: `my-membership-section.tsx` after "VĐV của tôi"; per player card: "Hội viên năm {year}", pill, amount (`formatVnd`), `PaymentQr` + bank lines + code copy; server action/POST via existing account fetch helper; error → section-only alert. Copy keys `account.membership.*` in vi/en.
10. **ui-consistency:verifying**.

## Rollback SQL
```sql
-- Loses every membership record and code. Old code ignores payment.memoPrefix (AppSetting row may stay).
DROP TABLE "Membership"; DROP TYPE "MembershipStatus";
DELETE FROM "AppSetting" WHERE "key" IN ('membership.feeVnd', 'membership.requiredForEntry', 'payment.memoPrefix');
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '<ts>_add_memberships';
```
(`AppSetting.key` is the primary key column, `app-setting.prisma:3`.)

## Todo List
- [x] finding-patterns (by hand) · [x] F tests (written with the code; modules absent on HEAD) · [x] schema/migration/rollback rehearsed · [x] shared + settings · [x] prefix setting (default identical) · [x] admin API · [x] visitor API · [x] merge · [x] admin UI · [x] client section · [ ] verifying (separate checker)

## Success Criteria (F = must fail on HEAD)
- Unchanged: `registration-payment.test.ts`, `registration-payment-code.test.ts`, `admin-registration-payment*.e2e-spec.ts`, `public-account-registration-payments.e2e-spec.ts` green with no edits to their expectations.
- **F** `membership.test.ts`: year from DATE, tz year at 31/12 23:30 UTC+7, code normalize (KMTHV + 6, body only, wrong length → null).
- **F** `memberships.e2e-spec.ts`: list NONE/PENDING/PAID/WAIVED; paid idempotent; waive without note 422; undo; bulk; RESULTS_OPERATOR 403; prefix setting `VTTF` → new registration code starts `VTTF`, old `KMT…` still found by search; merge conflict 409.
- **F** `public-account-memberships.e2e-spec.ts`: only owned players; code once (two POSTs same code); fee 0 → no transfer; QR payload has amount + code; another user's player → 404.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/shared test
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api exec vitest run test/memberships.e2e-spec.ts test/public-account-memberships.e2e-spec.ts test/admin-registration-payments.e2e-spec.ts test/public-account-registration-payments.e2e-spec.ts
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client test
```

## Switch
| Key | Default | Read where | Effect |
|---|---|---|---|
| `payment.memoPrefix` | `'KMT'` | registration submit (code), registrations query (search), admin paste extraction (via response) | Prefix of new transfer codes; default = today's output |
| `membership.feeVnd` | `0` | visitor membership view/code, admin row snapshot | 0 = no QR offered to visitors; admin marking still works |
The membership pages are new screens (no existing behaviour changes); the entry gate is 03c's `membership.requiredForEntry` (false).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Prefix change breaks old-code search | M×M | normalizer accepts stored full codes; e2e with old `KMT` code |
| Visitor pays wrong code/amount | M×L | manual confirm by BTC; code shown with copy button; amount fixed in QR |
| Race creating two rows | L×L | unique `(playerId,year)` + re-read on P2002 |
| `app-setting-registry.ts` edited by V1/V2 at same time | M×L | hot-file lane; one spread line |

## Security Considerations
- Admin routes ADMIN-only (`players.update`); visitor routes session-scoped, ownership by APPROVED claim, `no-store`, account-write rate limit. Bank data from settings only; QR built server-side (no third party). Audit every admin status change.

## Next Steps
- 03c gate reads `Membership`. Follow-up: Excel export of a year's members; bank-statement bulk matching.

## Unresolved questions
- Q1 Who may mark paid: ADMIN only (recommended) or also a "treasurer" role? Alternative: new role later (W6 pattern).
- Q2 Default prefix for VTTF launch: keep `KMT` or switch to `VTTF` in settings (owner decision, no deploy).
- Q3 Fee per category (youth/adult)? Recommend single fee v1; alternative: `membership.feeVndYouth` + age rule.

## Lead decisions (Session 2 — override defaults above where they differ)
- Marking uses the existing registration-payment confirm permission; no treasurer role. Code default prefix stays KMT; ops switches to VTTF before the first collection. One flat fee.
See [decisions](decisions.md).
