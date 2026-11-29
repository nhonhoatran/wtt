# Phase 08 — Pages wiring, browser e2e, final verification (Wave 2)

**File ownership:** `apps/client/src/app/[locale]/{account,sign-in,sign-up,verify-email,forgot-password,reset-password}/**`, `apps/client/playwright.config.ts`, `apps/client/tests/e2e/public-account.spec.ts`, `apps/client/tests/e2e/support/mailpit.ts`, `apps/client/tests/e2e/accessibility.spec.ts`; late i18n fixes in `apps/client/src/i18n/{vi,en}.json` (P03 is finished by now).
Runs in parallel with P09 (docs only, disjoint files).

## Context Links
- C7 actions/session/metadata ([P06](phase-06-client-server-actions-session-proxy.md#contract-c7-produced-here-consumed-by-p08-pages)), C8 components ([P07](phase-07-client-auth-ui-components-header.md#contract-c8-produced-here-consumed-by-p08-pages))
- `apps/client/tests/e2e/content-contact.spec.ts` (template), `support/content-fixture.ts`, `playwright.config.ts`, `apps/worker/src/worker-health-server.ts` (`GET /health`)

## Overview
Priority P1. Status: partly done 2026-11-28. Public-account spec passes; full e2e green in `next start` only; default `next dev` run has 5 desktop failures in pre-existing specs (under investigation); admin `/settings` smoke not run. Thin Server Component pages that wire actions into components, one Playwright spec that drives the full account lifecycle reading real mail from Mailpit, then a whole-repo verification gate.

## Consumes
- C1 behaviour from P04 (running API), worker from P05 (running, sends to Mailpit), C7, C8, C2 `PUBLIC_AUTH_PAGES`.
- Env: `MAILPIT_API_URL` (default `http://127.0.0.1:8025`), existing Playwright env.

## Key Insights
- Six empty route dirs are reused as-is: `account`, `sign-in`, `sign-up`, `verify-email`, `forgot-password`, `reset-password`. Resend has no page (inline form on sign-in, sign-up, verify).
- Pages are dynamic (session read); no `generateStaticParams`.
- Playwright needs the worker for mail: add it as a third `webServer` (`url: http://localhost:${WORKER_HEALTH_PORT:-3010}/health`, reuse locally). It also processes other queues during the run; that matches production behaviour, but verify the existing suite still passes.

## Requirements
Pages (`page.tsx` each, <80 lines):
| Page | Session rule | Renders |
|---|---|---|
| `sign-in` | signed in → redirect `/account` | `SignInForm` (`resetDone` from `?reset=1`), links |
| `sign-up` | signed in → redirect `/account` | `SignUpForm` |
| `forgot-password` | signed in → redirect `/account` | `ForgotPasswordForm` |
| `verify-email` | none | `VerifyEmailForm` |
| `reset-password` | none | `ResetPasswordForm` |
| `account` | not signed in → redirect `/sign-in` | `AccountPanel` |
All: `generateMetadata` → `noindexPageMetadata(t.auth.<page>.metaTitle)`; locale validated like other `[locale]` pages.

## Architecture
```
page.tsx (RSC) ─ getPublicSession() ─ redirect? ─ <Form locale copy={t.auth} action={xAction} …/>
Playwright ─ browser ─▶ client (3001) ─ server action ─▶ API (3000) ─ queue ─▶ worker ─ SMTP ─▶ Mailpit ◀─ HTTP API ─ spec
```

## Related Code Files
- Create: 6 `page.tsx`; `tests/e2e/public-account.spec.ts`; `tests/e2e/support/mailpit.ts` (`waitForMail(to, subjectPart)`, `linkFrom(message)`, `deleteMailsTo(to)` via `/api/v1/search`, `/api/v1/message/{ID}`, `DELETE /api/v1/search`)
- Modify: `playwright.config.ts` (worker webServer), `tests/e2e/accessibility.spec.ts` (add sign-in, sign-up, forgot, account-redirect target), vi/en.json only for keys P06/P07 reported missing
- Delete: none

## Implementation Steps
1. Write the six pages per table.
2. Manual smoke on `pnpm dev` (api, worker, client, Mailpit up): sign up vi, mail in Mailpit, verify, account, rename, sign out, header label switch desktop + 390 px.
3. `mailpit.ts` helper (poll ≤15 s; no fixed sleeps).
4. `public-account.spec.ts` (unique email per project, `x-real-ip` per test like contact spec):
   - sign-up (vi) → generic success → Mailpit mail subject vi → open link → URL hash stripped → click verify → lands `/vi/account`, header shows account link (desktop `.actions`, mobile menu panel) → rename → success status → reload shows new name → sign out → header shows sign-in.
   - sign-in before verify (second user) → resend form appears → second mail arrives.
   - forgot (en) → mail subject en → reset with new password → `/en/sign-in?reset=1` banner → old password fails → new password works.
   - `/vi/account` signed out → redirect sign-in; response has `X-Robots-Tag: noindex`; page `<meta name="robots" content="noindex, nofollow">`.
   - cookie check via `context.cookies()`: `__Secure-kamito-public.session_token`, httpOnly, secure, sameSite Lax, domain `localhost` host-only; no admin `better-auth` cookie.
5. Accessibility spec: add auth pages (axe, both locales).
6. Final gate (record outputs in the phase report):
   - `pnpm lint && pnpm typecheck && pnpm test && pnpm build`
   - `pnpm --filter @kamito/api test` (dev worker stopped)
   - `pnpm --filter @kamito/client test:e2e` (full suite, desktop + mobile)
   - Admin smoke: open admin `/settings`, new group "Tài khoản người xem" renders and saves a value.
   - `git diff --stat main -- apps/api/src/modules/auth packages/db/prisma/schema/auth.prisma docker/admin-nginx.conf` is empty.

## Todo List
- [x] 6 pages
- [x] Manual smoke desktop + mobile (covered by Playwright desktop + mobile projects; 390px overflow + keyboard-only checked)
- [x] Mailpit helper + public-account spec
- [x] Accessibility spec extended
- [~] Final gate: parts green (typecheck, lint, shared/worker/client/API unit+e2e, scripts, build). Root `pnpm test` as one command not recorded. Admin diff empty for `apps/api/src/modules/auth`, `apps/admin`, `auth.prisma` (not checked for `docker/admin-nginx.conf`).
- [ ] Admin `/settings` smoke: new group "Tài khoản người xem" renders and saves. NOT RUN. Open.

## Success Criteria
- [x] `public-account.spec.ts` passes on desktop and mobile (10/10 in both `next dev` and `next start` runs).
- [~] Existing Playwright specs pass with the worker webServer: 130/130 in `next start` (22 by-design skips). `next dev` default: 125 pass, 5 fail (desktop, deterministic). Open until verdict.
- [~] Final gate commands exit 0: see todo above; `pnpm --filter @kamito/client test:e2e` default (dev) is NOT green; use `E2E_NEXT_MODE=start`.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| `__Secure-` cookie dropped on http://localhost | M×H | Spec asserts cookie; if Chromium rejects, fall back in **dev/test only** is not allowed silently: stop and escalate (would need `useSecureCookies` env switch, a design change) |
| Worker webServer changes other specs' timing | M×M | Run full suite; if flaky, gate worker start with only `public-mail` queue via a documented follow-up, not by skipping tests |
| Mail arrives slowly | L×L | Poll up to 15 s |
| Proxy auth limiter trips during parallel e2e | M×L | Random `x-real-ip` per test (contact pattern) |

## Security Considerations
- E2E uses throwaway emails on `test.kamito.local`; Mailpit messages deleted after each test.
- Verify page requires a click → link scanners cannot create sessions.

## Next Steps
After gate: project-manager marks plan complete; P09 docs merged. Follow-ups: unresolved questions in [plan.md](plan.md#unresolved-questions). Rollback: revert page commit → routes 404; header link (P07) should be reverted with it.
