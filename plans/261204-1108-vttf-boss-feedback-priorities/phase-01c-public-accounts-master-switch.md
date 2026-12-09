# Phase 01c — Public accounts master switch (Wave V1, group V1-B)

Cook: `/ck:cook --auto F:/wtt/plans/261204-1108-vttf-boss-feedback-priorities/phase-01c-public-accounts-master-switch.md`
Blocked by: 01a merged (same contract/query/e2e helper files). Worktree `F:/wtt-wt/v1-p01c`, branch `v1/p01c`. Before: 01b.

> **Status (2026-12-04):** Done on `v1/integration` (HEAD `ed4b76a`; branch `v1/p01c` b2e2b48, 63d82fb). Reviewed, review fixes applied. Merged into `main` `f0f9f39`; current remote history includes this change. Review: [code-reviewer-261204-p01c-public-accounts-switch](reports/code-reviewer-261204-p01c-public-accounts-switch.md).

## Context Links
- plan.md row 1c; gap analysis row C1 (`public-auth-instance.ts:50 disableSignUp:false`)
- `docs/public-site.md` § "Tài khoản người xem", `docs/online-registration.md`, `docs/auth-and-rbac.md`
- Settings group `publicAccounts` already exists: `packages/shared/src/public-auth-settings.ts`

## Overview
Priority P0 · status merged into `main` `f0f9f39` · effort S+ (~5 h).
One global switch closes every visitor-account feature (sign-up, sign-in, email/password flows, claims, online registration, my matches). Staff-created players, admin inboxes and public pages stay as they are.

## Key Insights
- API surfaces: `PublicAuthController` (9 routes, class guard `SsrInternalGuard`) and every visitor route via `PublicAccountRoute()` = `Public() + UseGuards(SsrInternalGuard, PublicSessionGuard)` (claims, matches, registrations, receipts controllers). One new guard in those two places covers all.
- `AppSettingsModule` is `@Global`; `AppSettingsService.get` reads the DB each call (no stale replica cache) → one PK read per visitor request.
- Do **not** flip Better Auth `disableSignUp`: it is fixed at instance creation (no runtime switch) and the guard already refuses before Better Auth runs.
- Client reads settings only via `GET /site` (`getSiteConfig`, tag `settings`); the header gets `signedIn` from cookie presence in `app/[locale]/layout.tsx`.
- Client auth actions map errors in `lib/public-auth/auth-action-runner.ts` (status + code); account actions via `accountErrorMessage(copy.account.errors, code)`.

## Switch
| Key | Type / default | Group | Read by | Flipped to false |
|---|---|---|---|---|
| `publicAccounts.enabled` | boolean, **true** | publicAccounts | API guard (per request); `/site` → `publicAccountsEnabled` → client | API refuses visitor routes `403 PUBLIC_ACCOUNTS_CLOSED` (sign-out exempt); client hides account links/CTA and shows a closed notice |
Label: "Cho phép tài khoản người xem". Description: "Tắt thì không ai đăng ký, đăng nhập, nhận hồ sơ hay đăng ký thi đấu trực tuyến được. VĐV do BTC tạo không bị ảnh hưởng."

## Requirements
- F1 closed: sign-up, sign-in, verify-email, resend, forgot/reset password, me (GET/PATCH), lookup, claims, new-profile, registration context/list/submit/cancel, receipt upload, my matches → `403 { code: 'PUBLIC_ACCOUNTS_CLOSED' }`, checked **before** session lookup or body parsing.
- F2 sign-out always allowed (lets a visitor clear the cookie).
- F3 existing sessions: **kept, dormant** (not revoked, no data deleted). Re-opening restores them until normal expiry (`PUBLIC_SESSION_SECONDS`).
- F4 client closed: header shows no "Đăng nhập"/"Tài khoản" link; event overview hides the online-registration CTA; pages `/sign-up`, `/sign-in`, `/verify-email`, `/forgot-password`, `/reset-password`, `/account`, `/account/register/[eventSlug]` render a closed notice (HTTP 200, noindex as today) with a sign-out button when the session cookie exists.
- F5 unaffected: admin player CRUD, admin claim inbox, admin registrations/payments inbox, worker mails/sweeps, public results pages, local "follow player".
- NF: default true → no change on deploy; files < 200 lines.

## Architecture
`AppSetting` → `PublicAccountsOpenGuard.canActivate` (`settings.get(publicAuthSettings.publicAccountsEnabled)`; skip when handler has `@AllowWhenPublicAccountsClosed()` metadata) → `ForbiddenException({ code, message })`.
`PublicSiteQuery.config()` → `PublicSiteConfig.publicAccountsEnabled` → client `arePublicAccountsOpen()` (`lib/public-accounts-open.ts`, fallback registry default) → layout/header, event page CTA, 7 account pages.

## Related Code Files
- Modify (shared): `packages/shared/src/public-auth-settings.ts`, `packages/shared/src/public-site-contract.ts`, `packages/shared/src/public-account-contract.ts` (`PublicAccountErrorCode` += `PUBLIC_ACCOUNTS_CLOSED`), `packages/shared/src/public-auth-contract.ts` (`PublicAuthErrorCode` += same)
- Modify (API): `apps/api/src/modules/public-auth/public-auth.controller.ts`, `apps/api/src/modules/public-auth/public-auth.module.ts`, `apps/api/src/modules/public-account/common/public-account-route.decorator.ts`, `apps/api/src/modules/public-events/public-site.query.ts`, `apps/api/test/public-site.e2e-spec.ts`
- Modify (client): `apps/client/src/app/[locale]/layout.tsx`, `apps/client/src/components/layout/site-header.tsx`, `apps/client/src/components/events/event-registration-cta.tsx`, `apps/client/src/app/[locale]/events/[slug]/page.tsx`, pages `apps/client/src/app/[locale]/{sign-up,sign-in,verify-email,forgot-password,reset-password,account}/page.tsx`, `apps/client/src/app/[locale]/account/register/[eventSlug]/page.tsx`, `apps/client/src/lib/public-auth/auth-action-runner.ts`, `apps/client/src/i18n/{vi,en}.json`, `apps/client/tests/e2e/support/content-settings.ts`, `docs/public-site.md`
- Create: `apps/api/src/modules/public-auth/public-accounts-open.guard.ts`, `apps/api/test/public-accounts-switch.e2e-spec.ts`, `apps/client/src/lib/public-accounts-open.ts`, `apps/client/src/components/auth/public-accounts-closed-notice.tsx`, `apps/client/tests/e2e/public-accounts-switch.spec.ts`, `plans/261204-1108-vttf-boss-feedback-priorities/ui-consistency-checklist-p01c.md`
- Delete: none. Must not touch: `public-auth-instance.ts`, `public-session.guard.ts`, admin app, worker.

## Implementation Steps
1. `ui-consistency:finding-patterns` on: auth pages (`components/auth/*`, `.page-title`, notice/alert styles), header account links, `event-registration-cta`. Write `ui-consistency-checklist-p01c.md` (notice element, tone, button style for sign-out, copy).
2. Shared: `publicAccountsEnabled: defineAppSetting({ key: 'publicAccounts.enabled', group, schema: z.boolean(), defaultValue: true, editor: { kind: 'boolean' }, label, description })` in `public-auth-settings.ts` (registry already spreads it). Add `publicAccountsEnabled: boolean` to `PublicSiteConfig` (top level, not `display`). Add the code to both error unions.
3. Guard `public-accounts-open.guard.ts` (~35 lines): `@Injectable()`, inject `AppSettingsService`, `Reflector`; export `ALLOW_WHEN_CLOSED` + `AllowWhenPublicAccountsClosed = () => SetMetadata(ALLOW_WHEN_CLOSED, true)`; if metadata → true; if setting true → true; else `throw new ForbiddenException({ code: 'PUBLIC_ACCOUNTS_CLOSED', message: 'Public accounts are closed' })`. Provide + export in `PublicAuthModule`.
4. `PublicAuthController`: class `@UseGuards(SsrInternalGuard, PublicAccountsOpenGuard)`; `@AllowWhenPublicAccountsClosed()` on `signOut` only. `PublicAccountRoute()`: `UseGuards(SsrInternalGuard, PublicAccountsOpenGuard, PublicSessionGuard)` (order = closed check before session lookup).
5. `PublicSiteQuery.config()`: read the setting in the same `getMany`; return `publicAccountsEnabled`. Update the whitelist in `public-site.e2e-spec.ts`.
6. Client `lib/public-accounts-open.ts`: `arePublicAccountsOpen(): Promise<boolean>` = `(await getSiteConfig().catch(() => null))?.publicAccountsEnabled ?? appSettingRegistry.publicAccountsEnabled.defaultValue`.
7. `layout.tsx` passes `accountsOpen` to `SiteHeader`; header renders the two account `<Link>`s only when open. Event page passes `accountsOpen` to `EventRegistrationCta`; closed → `null`.
8. `PublicAccountsClosedNotice` (`'use client'`, ≤ 50 lines, props `copy: Dictionary['auth']`, `signedIn: boolean`, `signOutAction: AuthAction`): `<main id="content" className="container">` + `h1.page-title` + paragraph; when `signedIn`, the same sign-out form as `components/auth/account-panel.tsx` (`useAuthAction(signOutAction, copy)`). Each of the 7 pages: right after the locale check `if (!(await arePublicAccountsOpen())) return <PublicAccountsClosedNotice … signedIn={(await cookies()).has(PUBLIC_SESSION_COOKIE)} signOutAction={signOutAction} />` — before `getPublicSession`, so no API call.
9. `auth-action-runner.ts`: `if (response.status === 403 && code === 'PUBLIC_ACCOUNTS_CLOSED') return { status: 'error', message: copy.common.accountsClosed }`. Copy (vi/en): `auth.common.accountsClosed`, `auth.closed.title`, `auth.closed.body`, `account.errors.PUBLIC_ACCOUNTS_CLOSED`. Suggested vi: title "Tài khoản người xem đang tạm đóng", body "Ban tổ chức đang tạm đóng đăng ký, đăng nhập và đăng ký thi đấu trực tuyến. Kết quả và lịch thi đấu vẫn xem bình thường." (final copy per checklist).
10. `content-settings.ts`: add `withPublicAccountsEnabled(cms, value, run)` on top of `withAppSetting` (exported by 01a).
11. Docs: `docs/public-site.md` § Tài khoản người xem — switch, refused routes, dormant sessions, ops note.
12. `ui-consistency:verifying` (vi + en, desktop + mobile; closed and open states).

## Tests
- API `public-accounts-switch.e2e-spec.ts` (SSR header set like `public-auth-flow`): setting false → each auth route except sign-out answers 403 `PUBLIC_ACCOUNTS_CLOSED` without creating a `PublicUser`; a valid signed-in cookie gets 403 on `/me`, claims, registrations, matches; sign-out 200; flip back → same cookie works on `/me` (dormant, not revoked). Setting row restored in `finally`. Fails on HEAD.
- API `public-site.e2e-spec.ts`: whitelist + default `publicAccountsEnabled: true`.
- Client Playwright `public-accounts-switch.spec.ts` with `withPublicAccountsEnabled(cms, false)`: header has no sign-in link; `/vi/sign-up` and `/en/account` show the closed title; event overview with open registration shows no CTA. Restores the setting.
- Existing `public-account.spec.ts`, `online-registration.spec.ts`, `public-auth-*.e2e-spec.ts` unchanged and green (default true).

## Checks
```bash
cd /f/wtt-wt/v1-p01c && : "${PHASE_TEST_ENV:?path to a test.env whose DB ends in _test}" && set -a && . "$PHASE_TEST_ENV" && set +a && pnpm db:print-target
pnpm turbo run build --filter="./packages/*" && pnpm typecheck && pnpm lint
pnpm --filter @kamito/api exec vitest run test/public-accounts-switch.e2e-spec.ts test/public-site.e2e-spec.ts test/public-auth-flow.e2e-spec.ts test/public-account-registrations.e2e-spec.ts
pnpm --filter @kamito/client test && pnpm --filter @kamito/client test:e2e public-accounts-switch.spec.ts public-account.spec.ts --workers=1
```

## Todo List
- [x] Checklist p01c
- [x] Setting, contracts, guard, wiring
- [x] `/site` field + client helper, header, CTA, 7 pages, copy
- [x] Tests (API) + docs
- [x] Playwright `public-accounts-switch.spec.ts` (3/3 desktop passed; mobile skip declared in-spec)
- [ ] `ui-consistency:verifying` passed (code-level check OK in `ui-verify-261204-v1-public`; rendered check open)

## Success Criteria
- [x] Default: no visible or API change (full API run green except 2 login-limit specs; `public-account.spec.ts` 5/5 desktop + mobile)
- [x] Switch off: listed routes 403 with the code, sign-out works, notice shown, no account link (API `public-accounts-switch` spec in full API run; Playwright desktop)
- [x] Switch on: prior sessions work again (API spec, dormant session case)
- [ ] Rendered check of notice and header at 375 px and both locales (open, see `ui-verify-261204-v1-public`)

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Pending online registrations/payments stranded while closed | M×M | Staff inbox unaffected; ops note: close after the registration window or handle pending ones in admin |
| A new visitor route added later without the guard | M×M | All visitor routes use `PublicAccountRoute()`; API test enumerates routes |
| Verify/reset mails already queued lead to closed pages | L×L | Accepted; notice explains |
| Extra DB read per visitor request | L×L | PK lookup; visitor traffic is small |
Rollback: set the switch back to true (or DELETE = default); code revert is safe (no data).

## Security Considerations
Refusal happens before session lookup and Better Auth, so it leaks nothing about emails or sessions. SSR-only routes; status 403 with a code (not 404) so the client can show the notice. Only ADMIN (`settings.update`) can flip; audited.

## Next Steps
Ops (prod, GĐ1): turn off after deploy if public accounts are not used. 01b follows (shares contract/query/header/layout).

## Unresolved questions
1. Revoke public sessions when closing instead of dormant? Alternative adds a destructive bulk delete; default dormant.
2. 403 vs 404 for closed routes? Default 403 `PUBLIC_ACCOUNTS_CLOSED`; 404 would hide the feature but the client could no longer tell "closed" from "not found".
3. Keep receipt upload open while closed so pending payers can finish? Default closed (one rule); alternative exempts `PUT registrations/:id/receipt` with the same metadata decorator.

## Lead decisions (Session 2 — override defaults above where they differ)
- 403 PUBLIC_ACCOUNTS_CLOSED, sessions kept but blocked, no receipt-upload exception. Runbook precondition: close only when no online registration is awaiting payment.
See [decisions](decisions.md).
