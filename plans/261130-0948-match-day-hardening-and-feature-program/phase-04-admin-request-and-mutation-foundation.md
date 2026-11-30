# Phase 04 — Admin request and mutation foundation (Group B)

**Status: completed (f306186)** · reports: `fullstack-developer-261130-p04-admin-request.md`, `ui-verify-261130-p04-shell-pieces.md`, `code-reviewer-261130-p04-admin-request.md`

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-04-admin-request-and-mutation-foundation.md`
Blocked by: group A done. Parallel with P05, P06. Feeds P10, P11 (they copy the contracts below), W8.
<!-- Updated: Validation Session 1 - user approved the 3 small exports; UNAUTHORIZED also opens re-login; offline banner also shows when the server is unreachable, timeouts excluded (lead) -->

## Context Links
- Audit F14, F01 (transport part), F03 (idle note); checklist `ui-consistency-checklist.md` §c1, §c2, Q2/Q3
- `apps/admin/src/api/http-client.ts:30-48` (no signal/timeout), `components/step-up-modal.tsx:22-33` (retry pattern), `api/write-warnings.ts`
- API: `apps/api/src/modules/auth/session-resolver.service.ts:27,60` already has `touch:false`; `auth-guards.ts:31` never passes it; bull-board uses it for `/api/*` (`queue/bull-board-mount.ts:27`)

## Overview
Priority P1 · pending · effort M (~1.5 d). Transport timeout + background header, `useApiMutation`, re-login modal, offline banner, API honours the header. One pilot: `player-claim-decision-modal.tsx` (has inline error, warnings, code→copy map and an existing browser harness). No other screen migrates.

## Key Insights
- Uploads bypass `apiFetch` (XHR `upload-import-file.ts`, `fetch` in `media-upload-support.ts:27`): unchanged, no timeout.
- Slowest server tx = 60 s (`ranking-rules-save.service.ts:74`, snapshot publish), match writes 30 s (`MATCH_WRITE_TIMEOUT_MS`). A global 20 s write timeout would fake failures → default write timeout 75 s; match-day calls opt into 20 s and P11 reconciles the unknown outcome.
- Node `--test` strips types only: `ApiError`'s constructor parameter properties block importing `http-client.ts` in tests → make fields explicit (same constructor). Keep `http-client.ts` free of extensionless value imports (network flag lives inside it); `api-problem.ts` uses `import type` + duck typing.
- Only the first request after expiry gets `SESSION_IDLE_TIMEOUT` (row deleted, `session-resolver.service.ts:56-58`); later ones get `UNAUTHORIZED` → treat `UNAUTHORIZED` as re-login too while an identity is cached (flagged Q1).
- RQ mutations default `networkMode:'online'` → paused forever offline. Use `'always'` so offline fails fast and the draft stays.

## Requirements
- F: timeouts; `background` header on GET; `useApiMutation`; re-login modal + retry; ACCOUNT_DISABLED → /login; offline banner on shell pages only; API does not touch `lastSeenAt` for background GET/HEAD.
- NF: files < 200 lines; no new dependency; Vietnamese copy from checklist; follow ui-consistency (finding-patterns checklist §c1/§c2 already produced) before UI, `ui-consistency:verifying` after.

## Architecture (contracts — P10/P11 copy them)
```ts
// api/http-client.ts
export const MATCH_DAY_WRITE_TIMEOUT_MS = 20_000;
export interface ApiFetchInit { method?: string; body?: unknown; timeoutMs?: number /* 0 = none; default GET 30_000, else 75_000 */;
  signal?: AbortSignal /* RQ cancel → rethrow AbortError */; background?: boolean /* GET/HEAD only: header x-kamito-background: 1 */ }
// errors: ApiError(0,'NETWORK_ERROR', existing text) · ApiError(0,'TIMEOUT','Máy chủ không phản hồi kịp. Thao tác có thể đã được lưu, kiểm tra lại trước khi gửi lại.')
export function hasNetworkFailure(): boolean; export function subscribeNetworkFailure(cb: () => void): () => void; // set on fetch rejection, cleared by any HTTP response
// api/api-problem.ts
export type ApiProblemKind = 'offline' | 'timeout' | 'signed-out' | 'conflict' | 'invalid' | 'error';
export interface ApiProblem { kind: ApiProblemKind; code: string; text: string; error: unknown }
export function describeProblem(error: unknown, messages?: Record<string, string>): ApiProblem; // 0 NETWORK_ERROR→offline, TIMEOUT→timeout, 401→signed-out, 409→conflict, 400/422→invalid, else error
// api/use-api-mutation.ts — TanStack useMutation({ networkMode: 'always', retry: 0 })
export function useApiMutation<V, D>(o: { call: (v: V) => Promise<D>; successText?: string | ((d: D, v: V) => string);
  invalidate?: QueryKey[] | ((d: D, v: V) => QueryKey[]); stepUp?: boolean | ((v: V) => boolean); toastErrors?: boolean /* default true */;
  messages?: Record<string, string>; reconcile?: (v: V, p: ApiProblem) => Promise<D | undefined>; onSuccess?: (d: D, v: V) => unknown }):
  { run: (v: V) => Promise<D | null> /* never throws */; busy: boolean; problem: ApiProblem | null; clearProblem: () => void };
// pipeline: (stepUp ? runWithStepUp(call) : call) → signed-out with re-login code → await requestRelogin(code) → retry once
//   → offline/timeout/conflict + reconcile → landed data = success with text 'Đã lưu' → success: warnings ? showWarnings : successText toast; invalidate; onSuccess
// api/relogin-request.ts (no React): setReloginHandler(fn|null); requestRelogin(code): Promise<boolean> (false if no handler); isReloginCode(code)
```
API: `modules/auth/background-request.ts` `isBackgroundRead(req)` = method GET|HEAD and header `=== '1'`; `SessionGuard`: `resolve(req.headers, { touch: !isBackgroundRead(req) })`. Header constant `ADMIN_BACKGROUND_HEADER = 'x-kamito-background'` in `packages/shared/src/public-api.ts` (already exported, holds the other header names).

## Related Code Files
- Modify: `apps/admin/src/api/http-client.ts`, `apps/admin/src/app.tsx` (ReloginProvider beside StepUpProvider), `apps/admin/src/layout/admin-layout.tsx` (OfflineBanner first child of `Layout.Content`), `apps/admin/src/providers/auth-provider.ts` (onError → relogin; export `loginErrorMessage`*), `apps/admin/src/pages/login-page.tsx` (export `REASON_MESSAGES`*), `apps/admin/src/components/step-up-modal.tsx` (export `STEP_UP_Z_INDEX`*), `apps/admin/src/resources/player-claims/player-claim-decision-modal.tsx` (pilot), `apps/api/src/modules/auth/auth-guards.ts`, `packages/shared/src/public-api.ts`, `apps/api/test/session-idle-refresh.e2e-spec.ts`
- Create: `apps/admin/src/api/{api-problem,use-api-mutation,relogin-request}.ts`, `apps/admin/src/components/re-login-modal.tsx`, `apps/admin/src/layout/offline-banner.tsx`, `apps/api/src/modules/auth/background-request.ts` + `.test.ts`, `apps/admin/test/{api-transport,api-problem}.test.mjs`, `apps/admin/test/browser/request-foundation.browser.mjs`
- `*` exports pending the user's yes (checklist Q2); if no, copy the strings/constant into `re-login-modal.tsx` and do not touch that file.
- Must not touch: `queue/bull-board-mount.ts` (P06), `session-resolver.service.ts`, any results/event-hub file (P05/P10/P11), `pages/dashboard/**`, other feature screens.

## Implementation Steps
1. Shared header constant; API `background-request.ts` + guard change + unit test.
2. `http-client.ts`: explicit `ApiError` fields; own `AbortController` + `setTimeout` (no `AbortSignal.any`, older iOS); link caller `signal`; map timeout vs caller abort; background header for GET/HEAD; network flag.
3. `api-problem.ts`, `relogin-request.ts`, `use-api-mutation.ts` per contract.
4. `re-login-modal.tsx` (checklist §c2): step-up pattern; title "Đăng nhập lại để tiếp tục"; `Alert type="info" showIcon` with `REASON_MESSAGES[code]` when known; text "Tài khoản: {email}" from `useGetIdentity`; one `Input.Password autoFocus autoComplete="current-password"`, rule 'Nhập mật khẩu'; ok 'Đăng nhập', cancel 'Đăng xuất' (Refine `useLogout` → /login); `zIndex={STEP_UP_Z_INDEX}`; refusal via `loginErrorMessage` on the field (`form.setFields`). Success: `loadCurrentUser(true)`; different user id → `window.location.assign('/')`; `mustChangePassword` → `/change-password`; else resolve all waiters, `queryClient.invalidateQueries()`. No identity or ACCOUNT_DISABLED → handler returns false.
5. `auth-provider.onError`: 401 with re-login code and a handler → `void requestRelogin(code); return {}`; else today's logout + redirect.
6. `offline-banner.tsx` (§c1): `Alert type="warning" showIcon message="Mất kết nối" description="Kiểm tra mạng rồi thử lại."`, `marginBottom: token.margin`, no `banner` prop; visible while `!onlineManager.isOnline() || hasNetworkFailure()` (`useSyncExternalStore`). Shell only (login/print sit outside `AdminLayout`).
7. Pilot: decision modal uses `useApiMutation({ toastErrors:false, messages: CLAIM_ERROR_MESSAGES, call: … timeoutMs: MATCH_DAY_WRITE_TIMEOUT_MS })`; Alert shows `problem.text`. Same copy.

## Tests
- Unit (vitest) `background-request.test.ts`: GET+'1' true; POST+'1', GET without, value 'true', array header → false. **Fails on HEAD** (module absent).
- API e2e (real Postgres/Redis) in `session-idle-refresh.e2e-spec.ts`: (a) background GET `/auth/me` one minute before idle → 200 and `lastSeenAt` unchanged — **fails on HEAD**; (b) only background reads past the idle limit → 401 `SESSION_IDLE_TIMEOUT`; existing case still green.
- Unit (node --test) `api-transport.test.mjs` with a stub global `fetch` (unit double for the browser API, not an integration stand-in): TIMEOUT after `timeoutMs:50`; caller abort → AbortError not TIMEOUT; header sent on GET only; NETWORK_ERROR sets flag, later response clears; defaults 30 s/75 s via exported `defaultTimeoutMs(method)`. `api-problem.test.mjs`: each kind, `messages` override, non-ApiError.
- Browser (`request-foundation.browser.mjs`, real `/player-claims` route, Playwright routes as the server, 390 + 1440): 401 idle → modal (email text, reason) → sign-in → same body retried → success, note text kept — **fails on HEAD**; delayed reply + `page.clock.runFor(21_000)` → timeout text; `route.abort()` → offline text + banner, next 200 hides it; `context.setOffline(true/false)` toggles banner; warnings reply → warning toast; ACCOUNT_DISABLED → /login; "Đăng xuất" → /login. Existing `player-claims.browser.mjs` stays green.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target   # must print localhost:5433/kamito_tt_phase12_test
pnpm --filter @kamito/shared build && pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run src/modules/auth/background-request.test.ts test/session-idle-refresh.e2e-spec.ts test/permission-coverage.e2e-spec.ts
node --test --test-concurrency=1 apps/admin/test/browser/request-foundation.browser.mjs apps/admin/test/browser/player-claims.browser.mjs
```
(Dev worker stopped. `NODE_ENV` must be `test` or unset for browser tests.)

## Todo List
- [x] Header + API guard + tests
- [x] Transport (timeout, signal, background, network flag, ApiError fields)
- [x] api-problem, relogin-request, useApiMutation
- [x] Re-login modal, onError, offline banner
- [x] Pilot + browser suite; ui-consistency verifying

Sync notes: browser re-login test "fails on HEAD" reasoned only (not executed). ui-verify gaps: UNAUTHORIZED opens re-login with no reason line; modal screenshots taken mid-animation. Impl deviations 1, 2, 5 per fullstack report.

## Success Criteria
All listed tests green; the 3 marked tests fail on `206ec6b`; no screen except the pilot changed (`git diff --stat`); admin bundle builds; no `lastSeenAt` write for background reads.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Default 75 s write timeout still hides a hung write for a minute | M×L | Match-day calls use 20 s now; W8 moves the rest |
| Re-login as another account mid-draft | L×M | Email shown, not editable; different id → reload to `/` |
| Refine 401s and hook 401s race to two modals | M×L | One provider, one modal, shared waiter list |
| Existing polls (`use-ranking-date-context.ts:18`, `contact-message-list.tsx:16`, import/snapshot trackers) still extend sessions | H×L | Listed for W8; not in scope |

## Security Considerations
Background flag can only skip the idle refresh (never auth); honoured on GET/HEAD only; header passes nginx/Vite proxies unchanged. Password only in the modal → `POST /auth/sign-in/email` (same as login). No token/email in logs.

## Next Steps
P10/P11 use the contracts; W8 migrates the other ~30 hand-rolled writes and marks existing polls `background`. Docs (docs-manager after B): code-standards rule "Refine for CRUD lists/forms; RQ + `useApiMutation` for custom screens", auth-and-rbac idle note. Rollback: revert the phase commit (API change is backward compatible).

## Unresolved questions
1. Treat `UNAUTHORIZED` (session already gone) as re-login while an identity is cached? Default yes (otherwise a poll that consumed `SESSION_IDLE_TIMEOUT` sends the next write to /login).
2. Banner also on "last request could not reach the server" (venue Wi-Fi often reports online while dead)? Default yes; timeouts excluded.
3. Checklist Q2 exports (3 one-word exports) — yes/no.
