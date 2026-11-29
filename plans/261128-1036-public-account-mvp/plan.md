---
title: "Public-account MVP (visitor accounts on apps/client)"
description: "Email+password visitor accounts via a separate Better Auth instance, SMTP mail through the worker, same-origin server actions."
status: implemented
priority: P2
effort: 32h
branch: main
tags: [auth, better-auth, public-site, worker, mail, i18n, parallel]
created: 2026-11-28
---

# Public-account MVP

Scope: sign-up, mandatory email verification, sign-in/out, resend verification, forgot/reset, `/account` (view email, edit name). Out: player linking, registration, OAuth, CAPTCHA, account deletion.
Inputs: [researcher](../reports/researcher-261128-1309-public-auth-better-auth.md) · [scout](../reports/scout-261128-1309-public-account-client-api.md) · [auth-and-rbac](../../docs/auth-and-rbac.md) (admin posture untouched).

## Status (2026-11-28)
**Implemented, verified locally. Not committed, not deployed.** Docs (P09) still open. Admin untouched.
- Post-review fixes: C1 (async actions, build blocker), I1 (503 on session lookup error), I2 (IPv6 /64 keying), I3 (name dropped from mails), I4 (expiry sweep + index, migration `20261128140000_public_auth_expiry_indexes` added), I5 (safe SMTP errors), N2, N6, a11y hint.
- Accepted known limits: N1, N3, N5, N14.

## Architecture
- Browser → Next server action (same origin; Next checks Origin) → API `/api/v1/public-auth/*` (`SsrInternalGuard`, `x-verified-client-ip`) → Nest wrapper → `publicAuth.api.*` (own instance, `PUBLIC_AUTH_SECRET`, `cookiePrefix: kamito-public`, `Public*` tables).
- Set-Cookie: API → server action → `cookies().set()` (host-only). Server Components read session through `GET /public-auth/me` with only the public cookie forwarded, `no-store`. Never `publicGet()`.
- Mail: Better Auth hook → `PublicAuthMail` row (holds token) + BullMQ `public-mail` job `{ mailId }` → worker reloads the row, checks state, builds `PUBLIC_SITE_URL/{locale}/{verify-email|reset-password}#token=…`, sends via nodemailer, deletes the row. Token never in Redis, bull-board or logs.
- Privacy consent (user decision 2026-11-28, Decree 13/2023): mandatory sign-up checkbox linking `/{locale}/pages/chinh-sach-bao-mat`. Body `acceptPrivacy: true` (zod literal). `PublicUser.privacyAcceptedAt` set server-side by Better Auth hook, never client input.
- Default-deny: no catch-all relay, no raw Better Auth mount. Only the 9 wrapper routes in [P01](phase-01-db-schema-and-shared-contracts.md#contract-c1-http-api) exist.

## Phases
| # | Phase | Wave | Blocked by | Effort | Status | Progress / open |
|---|---|---|---|---|---|---|
| 01 | [DB schema + shared contracts](phase-01-db-schema-and-shared-contracts.md) | 0 | — | 3h | done | Migration applied to `kamito_tt_phase12_test`; I4 index added |
| 02 | [Env, infra, dependencies](phase-02-env-infra-and-dependencies.md) | 0 | — | 2h | done | `docker compose config` not run |
| 03 | [Client i18n + action-state contract](phase-03-client-i18n-and-action-contract.md) | 0 | — | 2h | done | — |
| 04 | [API public-auth module + API e2e](phase-04-api-public-auth-module.md) | 1 | 01, 02 | 7h | done | API 800/800; open nits N4/7/8/9/10/11/12/13 |
| 05 | [Worker public-mail queue](phase-05-worker-public-mail-queue.md) | 1 | 01, 02 | 3h | done | Worker 68/68; log-content assertion to re-verify |
| 06 | [Client server actions, session, proxy, SEO](phase-06-client-server-actions-session-proxy.md) | 1 | 01, 03 | 4h | done | Client 227/227; proxy 429 assertion to re-verify |
| 07 | [Client auth UI components + header](phase-07-client-auth-ui-components-header.md) | 1 | 01, 03 | 5h | done | — |
| 08 | [Pages wiring + browser e2e + final verification](phase-08-pages-wiring-browser-e2e.md) | 2 | 04, 05, 06, 07 | 4h | done | Public-account 10/10; dev-mode fails = pre-existing flakiness (HEAD 11/11, main 11/11); admin `/settings` renders groups from API registry, UI not clicked |
| 09 | [Docs update](phase-09-docs-update.md) | 2 | 04, 05, 06 | 2h | in progress | Changelog "Kiểm chứng" empty at sync; migration list stale |

Waves: W0 = 01 ‖ 02 ‖ 03. W1 = 04 ‖ 05 ‖ 06 ‖ 07. W2 = 08 ‖ 09. File ownership per path: see each phase file.

## Dependency graph
```mermaid
graph LR
  P01[01 DB+shared] & P02[02 env+infra] --> P04[04 API] & P05[05 worker]
  P01 & P03[03 i18n+state] --> P06[06 client server] & P07[07 client UI]
  P04 & P05 & P06 & P07 --> P08[08 pages+e2e]
  P04 & P05 & P06 --> P09[09 docs]
```

## Test evidence (2026-11-28, tester run)
- `typecheck` 18/18, `lint` 9/9 (`turbo --force`). Client `build` exit 0.
- Unit: shared 134, worker 68, client 227, scripts 18 pass / 1 skip (win32 by design). API 800/800, 0 skipped.
- Playwright `E2E_NEXT_MODE=start`: 130 pass, 22 skip (by design), 0 fail. Public-account 10/10 (desktop + mobile). CSP enforce 6/6.
- Playwright default (`next dev`): 125 pass, 5 fail, 22 skip. All 5 desktop, deterministic, in pre-existing specs (`accessibility:44`, `content-contact:18`, `content-home:16`, `content-pages:4`). All pass under `next start`. Not a regression: rerun HEAD 11/11, main 11/11, main desktop 62/62 ([debugger](reports/debugger-261128-dev-mode-e2e-failures.md)). Gate = `E2E_NEXT_MODE=start`.

## Decisions
- Privacy checkbox mandatory, slug `chinh-sach-bao-mat` (user, 2026-11-28). Page content is BTC's.
- Field pieces live in `components/auth/`; `ContactForm` unchanged.
- `rateLimitKey` in `@kamito/shared/rate-limit-key` subpath (uses `node:net`, barrel is browser-safe).
- Agents shared one working tree, no worktrees. Ownership kept disjoint per phase.
- Scope addition: I4 sweep + index migration (not in original plan).

## Rollback
Each phase = own commit(s). Migration additive (5 tables, 1 enum); reverting code leaves unused tables. Order: 08 → 07/06 → 05/04 → 02/03/01.

## Unresolved questions
1. Production SMTP provider and SPF/DKIM/DMARC for `MAIL_FROM` domain (deploy blocker).
2. Never-verified `PublicUser` rows accumulate. Retention sweep for unverified accounts, and at what age? (Current sweep covers tokens/sessions/verifications only.)
3. CI job for `public-account.spec.ts` (client Playwright is local-only; CI runs admin-full-flow only).
4. ~~Dev-mode e2e failures~~ — pre-existing `next dev` flakiness, not a regression. Optional: warm routes in global-setup.
5. Open nits not in fix list: N4, N7, N8, N9, N10, N11, N12, N13. Accept or schedule.
6. Accepted limits: N1, N3, N5, N14.
