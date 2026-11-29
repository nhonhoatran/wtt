# Phase 04 — API public-auth module + API e2e (Wave 1)

**File ownership:** `apps/api/src/modules/public-auth/**`, `apps/api/src/app.module.ts` (one import line), `apps/api/test/public-auth-*.e2e-spec.ts`, `apps/api/test/support/public-auth-kit.ts`, `apps/api/test/permission-coverage.e2e-spec.ts`, `apps/api/test/express-router-allowlist.e2e-spec.ts`; deletes empty `apps/api/src/common/email/`.
**Must not touch:** `apps/api/src/modules/auth/**`, `auth.prisma`, admin nginx, any shared/env file (owned by 01/02).

## Context Links
- [researcher](../reports/researcher-261128-1309-public-auth-better-auth.md) §1 config, §3 endpoints, §5 abuse
- Admin patterns (read only): `modules/auth/auth-instance.ts` (safe logger, `burnPasswordCheck`), `login-ip-rate-limiter.service.ts`, `public-content.controller.ts:162` (contact limiter + `x-verified-client-ip`), `content/publishing-enqueue.service.ts` (Queue + `withTimeout`), `common/guards/ssr-internal.guard.ts`
- Tests: `test/support/auth-test-kit.ts`, `public-api-kit.ts`, `route-probes.ts`, `contact.e2e-spec.ts`, `login-hardening.e2e-spec.ts`

## Overview
Priority P1. Status: done, verified locally 2026-11-28 (API 800/800; not committed). Post-review fixes applied: I1 (guard returns 503 on lookup error, test `public-session.guard.test.ts`), I2 (IPv6 /64 keying via shared `rateLimitKey`, tests `rate-limit-key.test.ts` + Redis limiter test), I3 and I5 are worker-side (P05). Open review items not in fix list: N4, N7, N8, N9, N10, N11, N12 (docs-side), N13 (e2e `latestMail` races any worker on same `QUEUE_PREFIX`; full run green, race not fixed). Accepted as known limits: N1, N3, N5, N14. Builds the second Better Auth instance and the Nest wrapper exposing exactly the 9 routes of contract C1, the Redis rate limiter, the mail outbox enqueue, `PublicSessionGuard`, and the API e2e suite.

## Consumes (Wave 0)
- C1 routes/bodies, C2 constants, C3 `publicMailJobOptions`/`QueueName.PublicMail`, C4 settings — all from `@kamito/shared` ([P01](phase-01-db-schema-and-shared-contracts.md)).
- Prisma delegates `publicUser|publicSession|publicAccount|publicVerification|publicAuthMail`.
- Env `PUBLIC_AUTH_SECRET`, `PUBLIC_SITE_URL`, `IP_HASH_SALT`, `QUEUE_PREFIX`, `REDIS_URL` ([P02](phase-02-env-infra-and-dependencies.md)).

## Key Insights
- Global admin guards are `APP_GUARD`s; controller must be `@Public()` and add its own guards. Do not reuse `SessionResolver`.
- `TrustedOriginMiddleware` matches `admin/*path`, `auth/*path` only; `public-auth/*` is not matched (correct: CSRF is checked by Next server actions; API is reachable only with SSR secret).
- Better Auth rejects calls without Origin: wrapper always sends `origin: new URL(PUBLIC_SITE_URL).origin`.
- `x-forwarded-for` passed to `auth.api` is set by the wrapper from the verified IP header, never copied from the incoming request.
- Mail hooks must not change response timing: hook does `void mail.enqueue(...).catch(logSafe)` and returns at once (no reliance on `backgroundTasks`). The promise is created inside the request's `AsyncLocalStorage` scope, so locale is preserved.
- Per-account hard lockout is forbidden. Per-email limit applies only to outgoing mail (silent skip), never to sign-in.
- Admin `auth-instance.ts` logger is duplicated (≈12 lines) rather than refactored, to keep admin auth files untouched. Accepted DRY trade-off.

## Requirements
- Functional: C1 exactly; unlisted paths 404; sign-up/resend/forgot always `202 {data:{accepted:true}}` on valid input; session 30 d absolute (`disableSessionRefresh: true`); reset revokes sessions; verify auto-signs-in.
- Non-functional: every file <200 lines; no token, URL, password or raw email in logs; per-IP buckets via Redis Lua (shared across replicas).

## Architecture
```
server action ──POST /api/v1/public-auth/x (x-internal-secret, x-verified-client-ip, cookie?)──▶
 PublicAuthController (@Public, SsrInternalGuard) ─ zod parseBody ─ honeypot ─ PublicAuthRateLimiter
   └▶ PublicAuthService: requestContext.run({locale, ip}) → publicAuth.api.<endpoint>({body, headers, asResponse:true})
        ├ hooks sendVerificationEmail/sendResetPassword → PublicMailEnqueueService (per-email limit → publicAuthMail.create → queue.add({mailId}))
        └ Response → status/body normalised + each Set-Cookie appended to res
 GET/PATCH /me: SsrInternalGuard + PublicSessionGuard (publicAuth.api.getSession({headers})) → prisma.publicUser
```
Files (`apps/api/src/modules/public-auth/`):
| File | Role |
|---|---|
| `public-auth-instance.ts` | `PUBLIC_AUTH_INSTANCE`, `createPublicAuth(prisma, env, mail)`; options below |
| `public-auth-logger.ts` | safe Better Auth logger (copy of admin approach) |
| `public-auth-request-context.ts` | `AsyncLocalStorage<{ locale; ip }>` |
| `public-auth-rate-limiter.service.ts` | buckets `sign-in`, `sign-up`, `mail` per IP; `mail-email` per email; Lua INCR+EXPIRE; key `${QUEUE_PREFIX}:public-auth:<bucket>:<sha256(salt:value)>:<window>` |
| `public-mail-enqueue.service.ts` | own `Queue(QueueName.PublicMail)`; per-email check; create row; `withTimeout(add)`; on add failure delete row, log `{mailId, kind}` |
| `public-session.guard.ts` | 401 `UNAUTHORIZED` when no session or user not verified; sets `req.publicAuth = { userId, sessionId }` |
| `public-auth-response.ts` | `relaySetCookies(response, res)`, `readJson`, error-code mapping |
| `public-auth.service.ts` | one method per route; normalisation rules below |
| `public-auth.controller.ts` | 9 routes, `@HttpCode` per C1 |
| `public-auth.module.ts` | providers + controller; imported in `app.module.ts` |

Instance options: `appName:'kamito-public'`, `baseURL: publicOrigin`, `basePath:'/api/v1/public-auth'` (never mounted), `secret: PUBLIC_AUTH_SECRET`, `trustedOrigins:[publicOrigin]`, model names `publicUser/publicSession/publicAccount/publicVerification`, `session:{expiresIn: PUBLIC_SESSION_SECONDS, disableSessionRefresh:true}`, `emailAndPassword:{enabled, disableSignUp:false, requireEmailVerification:true, minPasswordLength:8, maxPasswordLength:128, resetPasswordTokenExpiresIn:3600, revokeSessionsOnPasswordReset:true, sendResetPassword}`, `emailVerification:{sendOnSignUp:true, sendOnSignIn:true, autoSignInAfterVerification:true, expiresIn:86400, sendVerificationEmail}`, `rateLimit:{enabled:false}`, `telemetry:{enabled:false}`, `advanced:{cookiePrefix:'kamito-public', useSecureCookies:true, disableOriginCheck:false, disableCSRFCheck:false, defaultCookieAttributes:{httpOnly:true,secure:true,sameSite:'lax'}, ipAddress:{ipAddressHeaders:['x-forwarded-for']}}`.

Normalisation:
| Route | Rule |
|---|---|
| sign-up | zod rejects missing/false `acceptPrivacy` → 422 (DTO validation runs before the handler). `user.additionalFields.privacyAcceptedAt {type:'date', required:false, input:false}` + `databaseHooks.user.create.before` sets `privacyAcceptedAt: new Date()` (confirm option names in 1.7.21 types). Rate limit `sign-up` (fail-closed → 503). Honeypot → 202 without calling Better Auth. Any Better Auth 2xx/4xx → 202 same body, **drop Set-Cookie**. 5xx → log, 503 |
| sign-in | limit `sign-in` (fail-open). 401 → `INVALID_EMAIL_OR_PASSWORD`; 403 `EMAIL_NOT_VERIFIED` kept; other 4xx → 401 invalid |
| verify-email | limit `sign-in`. Any token error → 400 `INVALID_TOKEN` |
| resend / forgot | limits `mail` (fail-closed → 503). Always 202 same body; Better Auth result ignored (logged if 5xx) |
| reset-password | limit `sign-in`. Token errors → 400 `INVALID_TOKEN`; password length → 422 (zod first) |
| sign-out | no limit; always 200; relay clearing cookies |
| PATCH /me | `publicUpdateNameBody.strict()`; `prisma.publicUser.update` (not Better Auth `/update-user`) |

Duplicate sign-up timing: check installed `better-auth/dist/api/routes/sign-up*` — if the existing-user path skips password hashing, call `hashPassword(password)` from `better-auth/crypto` in `emailAndPassword.onExistingUserSignUp` (confirm the option name in 1.7.21 types) so both paths spend one scrypt.

## Related Code Files
- Create: 10 module files above; `apps/api/src/modules/public-auth/public-auth-log-privacy.test.ts`, `public-auth-rate-limiter.test.ts`; `apps/api/test/support/public-auth-kit.ts`; `apps/api/test/public-auth-flow.e2e-spec.ts`, `public-auth-abuse.e2e-spec.ts`, `public-auth-isolation.e2e-spec.ts`
- Modify: `apps/api/src/app.module.ts`, `test/permission-coverage.e2e-spec.ts`, `test/express-router-allowlist.e2e-spec.ts`
- Delete: empty dir `apps/api/src/common/email/` (mail is sent only by the worker)

## Implementation Steps
1. Read installed Better Auth 1.7.21 types for: `onExistingUserSignUp`, `sendVerificationEmail` args (`{user,url,token}`), `verifyEmail` without `callbackURL` (JSON + cookie), `resetPassword`, `requestPasswordReset`, `sendVerificationEmail` endpoint behaviour for unknown/verified emails. Note findings in code comments, not assumptions.
2. Request context, logger, rate limiter (+ unit test with real Redis; fail-open/closed with an unreachable `redis://127.0.0.1:1` client).
3. Mail enqueue service (expiresAt = now + 86400 s verify / 3600 s reset; locale from context, default `vi`).
4. Instance factory; module providers (`PUBLIC_AUTH_INSTANCE` via factory injecting `PrismaService`, `API_ENV`, mail service).
5. Response helpers, service, controller; `PublicSessionGuard`.
6. Register module in `app.module.ts`; remove empty `common/email/`.
7. `public-auth-kit.ts`: wraps `AuthTestKit.start()` app; helpers `post(path, body, {ip, cookie})` with SSR secret, `latestMail(email, kind)` via `prisma.publicAuthMail` (real row, real token), `setSetting(key, value)` via `AppSetting` rows, `cookieFrom(res)`.
8. E2E `public-auth-flow`: sign-up without `acceptPrivacy` / with `false` → 422, no user; sign-up with `privacyAcceptedAt` in body is ignored (server sets it); sign-up(en) → `PublicUser.privacyAcceptedAt` ≈ now → row kind VERIFY, locale `en` → sign-in before verify 403 + new row → verify → Set-Cookie (`__Secure-kamito-public.session_token`, HttpOnly, Secure, SameSite=Lax, no Domain, Max-Age 2592000) → `/me` 200 → PATCH name (trim, 121 chars 422, `email` field 422) → sign-out → `/me` 401. Reset: forgot → row → sign in elsewhere → reset → old cookie 401 → new password sign-in 200 → same token again 400. `PublicSession.expiresAt` ≈ +30 d.
9. E2E `public-auth-abuse`: enumeration parity (sign-up new/verified/unverified duplicate; forgot known/unknown; resend unknown/unverified/verified: identical status + body + no Set-Cookie; rows only where expected); sign-in unknown vs wrong password identical; duplicate-sign-up median time ≥ 0.5× new-sign-up median over 5 runs; honeypot → 202, no user; rate limits (set thresholds to 1–2 via settings, expect 429 + `Retry-After`; per-email mail cap → 202 but one row); missing SSR secret 403; missing/invalid IP 422.
10. E2E `public-auth-isolation`: admin cookie on `/public-auth/me` 401 (both as-is and renamed to public cookie name); public cookie on `/api/v1/auth/me` 401 (as-is and renamed); same email in admin `User` and `PublicUser` independent; unlisted paths with SSR secret → 404 (`/sign-up/email`, `/sign-in/email`, `/get-session`, `/update-user`, `/change-email`, `/delete-user`, `/list-sessions`, `/sign-in/social`, `/request-password-reset`, `/reset-password/x`, `/verify-email` GET).
11. `permission-coverage`: add `(public-auth/` to allowed public prefixes; assert every `public-auth` handler carries `SsrInternalGuard` (Nest `__guards__` metadata on class or method).
12. `express-router-allowlist`: assert no Express-level route under `/api/v1/public-auth` (Better Auth public instance is never mounted).
13. Run `pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint && pnpm --filter @kamito/api test` (stop dev worker first, per code-standards).

## Todo List
- [x] Better Auth 1.7.21 behaviour checked in installed source (step 1)
- [x] Context, logger, limiter (+test)
- [x] Mail enqueue service
- [x] Instance, module, guard, service, controller
- [x] app.module wiring; empty `common/email/` removed
- [x] Kit + 3 e2e specs; coverage + allowlist specs updated
- [x] Full API test suite green (publishing spec needs QUEUE_PREFIX=kamito-tt:test, passes with it)

## Success Criteria
- [x] All API tests pass: 135 files, 800/800, 0 skipped (2026-11-28). Includes admin auth/login-hardening/permission-coverage/allowlist specs.
- [x] `public-auth-log-privacy.test.ts` present and passing in the 800 run. Log-content assertions not re-read in this sync.
- [x] No diff under `apps/api/src/modules/auth/` (tester check 10: empty, no untracked files).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Better Auth behaviour differs from researcher notes (duplicate sign-up, resend for verified) | M×H | Step 1 reads installed source; wrapper normalises regardless of inner result |
| `__Secure-` cookie rejected on `http://localhost` | M×M | Chromium/Firefox treat localhost as secure; P08 browser e2e proves it. Fallback: none needed in prod (https) |
| Admin global guards block public routes | L×H | `@Public()` + coverage test |
| ALS context lost in fire-and-forget hook | L×M | Locale e2e (`en` row) proves propagation |
| Redis down → sign-up 503 for everyone | M×M | Intentional fail-closed for abuse-prone buckets; sign-in fails open like admin. Documented by P09 |
| Timing test flaky on Windows | M×L | Ratio-based (detects missing scrypt only), 5 runs, medians |

## Security Considerations
- Default-deny: only wrapper routes; Better Auth handler never mounted; unlisted-path probe test.
- Separate secret, cookie prefix, tables, guard; cross-cookie tests both directions.
- Enumeration: constant bodies, no cookies on sign-up, generic copy; per-email mail cap silent.
- Logs: ids and kinds only; email hashed in Redis keys; no PII in keys.

## Next Steps
Feeds 08 (browser e2e) and 09 (docs). Rollback: revert commit(s); tables stay unused.
