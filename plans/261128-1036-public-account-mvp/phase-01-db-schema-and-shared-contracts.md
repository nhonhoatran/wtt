# Phase 01 — DB schema + shared contracts (Wave 0)

**File ownership:** `packages/db/prisma/schema/public-auth.prisma`, `packages/db/prisma/migrations/*_add_public_auth/**`, `packages/shared/src/{public-auth-contract.ts,public-auth-contract.test.ts,public-auth-settings.ts,public-mail-job.ts,queue-names.ts,queue-names.test.ts,app-setting-definition.ts,app-setting-registry.ts,index.ts}`

## Context Links
- [researcher §1-3](../reports/researcher-261128-1309-public-auth-better-auth.md) (Prisma models, endpoints)
- `packages/db/prisma/schema/auth.prisma` (admin shape, do not edit), `packages/shared/src/{queue-names,auth-settings,app-setting-definition,app-setting-registry,revalidate-job-options}.ts`
- `docs/code-standards.md` §Database và migration, §Worker và queue, §Settings hay env

## Overview
Priority P1 (blocks Wave 1). Status: implemented, verified locally 2026-11-28 (not committed). Adds the public tables + migration and every cross-phase contract: HTTP routes and bodies, cookie names, mail job payload, settings keys. Later phases import these; they never redefine them.

## Key Insights
- Prisma adapter calls `prisma[modelName]` verbatim → Better Auth `modelName` = camelCase delegate (`publicUser`).
- Better Auth 1.7.21 email-verification tokens are JWTs and are **not stored**. Reset tokens are stored in `verification.identifier` (`reset-password:<token>`). To keep job payloads id-only (worker rule `apps/worker/src/main.ts:13`), we need our own short-lived row that carries the token: `PublicAuthMail`. The worker deletes it after sending. Redis/bull-board only ever see `{ mailId }`.
- No FK to admin `User`. Same email may exist in both worlds independently.
- Rate-limit thresholds are operational parameters → `AppSetting` (code-standards). Proxy page-level flood cap is a process safety ceiling → code constant.

## Requirements
- Functional: 5 models + 1 enum; contracts C1–C4 below exported from `@kamito/shared`.
- Non-functional: additive migration only; files <200 lines; zod 4 (already a shared dep).

## Architecture
### Prisma (`public-auth.prisma`)
- `PublicUser`: `id String @id`, `email @unique`, `emailVerified Boolean @default(false)`, `name String`, `image String?`, `privacyAcceptedAt DateTime` (comment: "Decree 13/2023 consent; set by API hook at sign-up, never from client input"), `createdAt @default(now())`, `updatedAt @updatedAt`, relations `sessions`, `accounts`, `mails`.
- `PublicSession`: `id`, `token @unique`, `expiresAt`, `ipAddress?`, `userAgent?`, `userId` FK cascade + `@@index([userId])`, `createdAt`, `updatedAt`.
- `PublicAccount`: `id`, `accountId`, `providerId`, `userId` FK cascade + index, `password String?`, `accessToken? refreshToken? idToken?`, `accessTokenExpiresAt? refreshTokenExpiresAt?`, `scope?`, `createdAt`, `updatedAt`.
- `PublicVerification`: `id`, `identifier` + `@@index`, `value`, `expiresAt`, `createdAt`, `updatedAt`.
- `enum PublicAuthMailKind { VERIFY_EMAIL RESET_PASSWORD }`
- `PublicAuthMail`: `id String @id @default(uuid())`, `kind PublicAuthMailKind`, `userId` FK→PublicUser cascade + index, `locale String` ('vi'|'en'), `token String`, `expiresAt DateTime`, `createdAt @default(now())`. Comment: "Outbox carrying a one-time token to the worker; deleted after send or expiry."

### Contract C1: HTTP API
Base `/${API_GLOBAL_PREFIX}/${PUBLIC_AUTH_SEGMENT}` = `/api/v1/public-auth`. All routes: header `x-internal-secret` (else 403 `SSR_ONLY`). Write routes except sign-out: header `x-verified-client-ip` valid IP (else 422 `CLIENT_IP_REQUIRED`). Errors use the global envelope `{ error: { code, message, fields? } }`.

| Method path | Body (zod in contract) | Success | Errors |
|---|---|---|---|
| POST `/sign-up` | `publicSignUpBody {name,email,password,locale,acceptPrivacy: z.literal(true),website?}` | 202 `{data:{accepted:true}}` (new, duplicate, honeypot alike) | 422, 429, 503 |
| POST `/sign-in` | `publicSignInBody {email,password,locale}` | 200 `{data:PublicAccountUser}` + Set-Cookie | 401 `INVALID_EMAIL_OR_PASSWORD`, 403 `EMAIL_NOT_VERIFIED`, 422, 429 |
| POST `/sign-out` | — (cookie) | 200 `{data:{ok:true}}` + clearing Set-Cookie | never fails for missing session |
| POST `/verify-email` | `publicTokenBody {token}` | 200 `{data:PublicAccountUser}` + Set-Cookie | 400 `INVALID_TOKEN`, 429 |
| POST `/resend-verification` | `publicEmailBody {email,locale,website?}` | 202 `{data:{accepted:true}}` | 422, 429, 503 |
| POST `/forgot-password` | `publicEmailBody` | 202 `{data:{accepted:true}}` | 422, 429, 503 |
| POST `/reset-password` | `publicResetPasswordBody {token,newPassword}` | 200 `{data:{ok:true}}` | 400 `INVALID_TOKEN`, 422, 429 |
| GET `/me` | — (cookie) | 200 `{data:PublicAccountUser}` | 401 `UNAUTHORIZED` |
| PATCH `/me` | `publicUpdateNameBody {name}` | 200 `{data:PublicAccountUser}` | 401, 422 |

`PublicAccountUser = { id, email, name, emailVerified: boolean, createdAt: string(ISO) }`.

### Contract C2: constants (`public-auth-contract.ts`)
`PUBLIC_AUTH_SEGMENT='public-auth'`, `PUBLIC_AUTH_ROUTES` (map of the 9 path segments), `PUBLIC_AUTH_LOCALES=['vi','en']`, `PUBLIC_AUTH_COOKIE_PREFIX='kamito-public'`, `PUBLIC_SESSION_COOKIE='__Secure-kamito-public.session_token'`, `PUBLIC_SESSION_SECONDS=2_592_000` (30 d), `PUBLIC_PASSWORD_MIN=8`, `PUBLIC_PASSWORD_MAX=128`, `PUBLIC_NAME_MAX=120`, `PUBLIC_EMAIL_MAX=254`, `VERIFIED_CLIENT_IP_HEADER='x-verified-client-ip'`, `PUBLIC_AUTH_PAGE_POST_LIMIT={windowSeconds:60,maxRequests:30}` (proxy ceiling), `PublicAuthErrorCode` union, `PUBLIC_AUTH_PAGES=['account','sign-in','sign-up','verify-email','forgot-password','reset-password']`, `PUBLIC_PRIVACY_PAGE_SLUG='chinh-sach-bao-mat'`.
Zod: email = trim + lowercase + `.email()` + max 254; name = trim, 1..120; password = 8..128 (no trim); token = 1..2048; `website` optional max 500.

### Contract C3: mail job (`public-mail-job.ts`)
`QueueName.PublicMail='public-mail'`; `PUBLIC_MAIL_SEND_JOB='send-public-mail'`; `type PublicMailJob={ mailId: string }`; `publicMailJobOptions(mailId)` → `{ jobId: 'pmail-'+mailId, attempts: 5, backoff:{type:'exponential',delay:10_000}, removeOnComplete:true, removeOnFail:{age:604_800} }`; `PUBLIC_MAIL_ENQUEUE_TIMEOUT_MS=2_000`. Link format (worker builds): `${PUBLIC_SITE_URL}/${locale}/verify-email#token=${encodeURIComponent(token)}` and `/reset-password#token=…`.

### Contract C4: settings (`public-auth-settings.ts`, new group `publicAccounts` label "Tài khoản người xem")
| Key | Default | Range | Used for |
|---|---|---|---|
| `publicAuth.rateLimit.windowSeconds` | 900 | 60–86400 | window of all buckets |
| `publicAuth.signIn.ipMaxRequests` | 20 | 3–1000 | sign-in, verify-email, reset-password per IP |
| `publicAuth.signUp.ipMaxRequests` | 5 | 1–1000 | sign-up per IP |
| `publicAuth.mail.ipMaxRequests` | 10 | 1–1000 | resend + forgot per IP |
| `publicAuth.mail.emailMaxRequests` | 3 | 1–50 | mails per email hash; over → mail silently skipped |

## Related Code Files
- Create: `packages/db/prisma/schema/public-auth.prisma`, migration dir (generated), `packages/shared/src/public-auth-contract.ts`, `public-auth-contract.test.ts`, `public-auth-settings.ts`, `public-mail-job.ts`
- Modify: `packages/shared/src/queue-names.ts`, `queue-names.test.ts`, `app-setting-definition.ts` (group), `app-setting-registry.ts` (spread), `index.ts` (exports)
- Delete: none

## Implementation Steps
1. `pnpm db:print-target`; confirm local dev DB. Start `docker compose -f docker-compose.dev.yml up -d postgres redis`.
2. Write `public-auth.prisma` per Architecture. Header comment: Better Auth shape, separate from admin.
3. `pnpm --filter @kamito/db exec prisma migrate dev --create-only --name add_public_auth`. Read SQL: only `CREATE TYPE/TABLE/INDEX` + FKs among Public* tables. No statement touches `User/Session/Account/Verification`.
4. `prisma migrate dev` (apply) + `prisma generate`.
5. Write `public-auth-contract.ts` (C1 types, C2 constants, zod bodies). Split into `public-auth-contract.ts` + `public-mail-job.ts` to stay <200 lines.
6. Add `PublicMail` to `QueueName`; import job name from `public-mail-job.ts` (no cycle: job file imports `QueueName`).
7. Write `public-auth-settings.ts` with `defineNumberSetting` (Vietnamese labels like `auth-settings.ts`); add group to `APP_SETTING_GROUPS`; spread into registry.
8. Export new files from `index.ts`.
9. Tests: `public-auth-contract.test.ts` (email normalised, password 7/8/128/129, name 0/1/120/121, locale only vi|en, cookie name starts `__Secure-kamito-public.`), `queue-names.test.ts` (PublicMail registered, job id prefix).

## Todo List
- [x] Prisma schema + migration generated and reviewed (via `migrate diff`, additive only)
- [x] Migration applied locally: `prisma migrate deploy` on `kamito_tt_phase12_test` (2026-11-28), status clean; client generated, `prisma validate` OK
- [x] Contract + mail-job + settings files
- [x] queue-names, registry, group, index updated
- [x] Shared tests pass (134/134)
- [x] Post-review (I4): `@@index([expiresAt])` on PublicAuthMail/PublicSession/PublicVerification via migration `20261128140000_public_auth_expiry_indexes`. Scope addition, not in original plan.

## Success Criteria
- [x] `prisma validate` OK; `migrate status` clean (2026-11-28, test DB).
- [x] `pnpm --filter @kamito/shared test` passes (134). [ ] `pnpm --filter @kamito/shared build` not run in the full run; open.
- [x] `pnpm typecheck` repo-wide passes (18/18, 2026-11-28).
- [x] Settings and API suite green (API 800/800 incl. settings specs, 2026-11-28).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Field names drift from Better Auth expectations → runtime adapter errors | M×H | Copy admin `auth.prisma` field names exactly; P04 e2e sign-up catches drift |
| New settings group breaks admin `/settings` UI rendering | L×M | Group added to `APP_SETTING_GROUPS`; P08 smoke-opens `/settings` |
| Migration name collides | L×L | Prisma timestamp prefix |

## Security Considerations
- `PublicAuthMail.token` is plaintext for ≤24 h (same as Better Auth's own reset row). Deleted after send; never selected by any API read route.
- Cookie name constant prevents accidental use of admin `better-auth.*` cookie.

## Next Steps
Unblocks 04, 05 (with 02), 06, 07 (with 03). Rollback: revert commit; drop tables via a new migration only if needed.
