# Public-account Better Auth instance (NestJS API)

**Date:** 2026-11-28 | **Installed:** better-auth **1.7.21** | **Method:** installed TS source (core types, `dist/api/routes`, prisma adapter) + repo files. No web docs.

## Ranked decisions

1. **Topology:** browser → Next.js same-origin route (`/api/auth/*` on client origin) → API `/api/v1/public-auth/*` via `API_INTERNAL_URL` + `x-internal-secret`. Reject direct cross-origin (CORS, SameSite=None) and Traefik path routing (API must stay domain-less).
2. **API surface:** Nest wrapper controllers over `publicAuth.api.*` (`asResponse: true`), guarded by `SsrInternalGuard`, relaying `Set-Cookie`/`Location`. Fallback: Express raw mount (admin pattern). Wrapper wins: zod DTO per endpoint, no second default-deny list.
3. **Abuse control:** Redis Lua fixed-window (reuse `LoginIpRateLimiter` shape) in Nest; built-in `rateLimit.customStorage` as second layer.
4. **Mail:** BullMQ `public-mail` queue, worker sends via nodemailer. Fallback: inline nodemailer + `backgroundTasks`.

## 1. Two instances

- `appName` does **not** set cookie names. Prefix = `advanced.cookiePrefix || "better-auth"` (`dist/cookies/index.mjs:28`). Admin sets none, so admin cookies are `__Secure-better-auth.session_token`. Public must set `cookiePrefix` explicitly.
- `secret` signs cookies **and** email-verification JWTs (`createEmailVerificationToken` → `signJWT(…, secret)`). Sharing it lets verification tokens cross instances. Use new `PUBLIC_AUTH_SECRET` (>=32 bytes; add to env-schema, compose, `.env.example`).
- No process-wide auth singletons found in server code. Isolation is per `betterAuth()` instance.
- **Real collision risk is Nest, not cookies:** `SessionGuard`, `MustChangePasswordGuard`, `PermissionGuard`, `StepUpGuard` are global `APP_GUARD`s bound to admin `AUTH_INSTANCE`. Public controllers need `@Public()` plus their own `PublicSessionGuard`. Do not reuse `SessionResolver`.
- `TrustedOriginMiddleware` covers only admin routes. Copy admin's safe `logger` (URLs contain tokens).

```ts
betterAuth({
  appName: 'kamito-public',
  baseURL: `${env.PUBLIC_SITE_URL}/api/auth`,   // mail links land on client origin
  basePath: '/api/auth',
  secret: env.PUBLIC_AUTH_SECRET,
  trustedOrigins: [new URL(env.PUBLIC_SITE_URL).origin],
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
  telemetry: { enabled: false },
  user: { modelName: 'publicUser' },
  session: { modelName: 'publicSession', expiresIn: /* decide */ 1_209_600 },
  account: { modelName: 'publicAccount' },
  verification: { modelName: 'publicVerification' },
  emailAndPassword: {
    enabled: true, disableSignUp: false, requireEmailVerification: true,
    minPasswordLength: 8, maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: 3600, revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => mail.sendReset(user.email, url),
  },
  emailVerification: {
    sendOnSignUp: true, sendOnSignIn: true, autoSignInAfterVerification: true, expiresIn: 86400,
    sendVerificationEmail: async ({ user, url }) => mail.sendVerify(user.email, url),
  },
  rateLimit: { enabled: true, customStorage: redisConsume },  // default storage memory; enabled only if isProduction
  advanced: {
    cookiePrefix: 'kamito-public',
    useSecureCookies: true,
    defaultCookieAttributes: { httpOnly: true, secure: true, sameSite: 'lax' },
    backgroundTasks: { handler: (p) => { void p.catch(logSafe); } },  // timing, section 5
  },
});
```

## 2. Prisma tables

- Adapter does `prisma[modelName]` (verbatim, unless `usePlural`). **`modelName` must be the camelCase delegate** (`publicUser` ↔ `PublicUser`). Keep default field names; skip `fields` (YAGNI).
- `PublicUser`: `id @id`, `email @unique`, `emailVerified Boolean @default(false)`, `name`, `image String?`, `createdAt`, `updatedAt`.
- `PublicSession`: `id`, `token @unique`, `expiresAt`, `ipAddress?`, `userAgent?`, `userId` FK cascade (`@@index`), `createdAt`, `updatedAt`.
- `PublicAccount`: `id`, `accountId`, `providerId` (`credential`), `userId` FK cascade (`@@index`), `password String?`, `accessToken/refreshToken/idToken?`, `accessTokenExpiresAt/refreshTokenExpiresAt?`, `scope?`, `createdAt`, `updatedAt`.
- `PublicVerification`: `id`, `identifier` (`@@index`), `value`, `expiresAt`, `createdAt`, `updatedAt`. Reset rows use `reset-password:<token>`.
- No admin extras, no FK to admin `User`. Separate migration in `packages/db`.

## 3. Verification and reset (1.7.21 endpoints)

Verified semantics:
- `requireEmailVerification`: sign-up gives **no session**. Unverified sign-in → 403 `EMAIL_NOT_VERIFIED` (re-mails only if `sendOnSignIn`). Duplicate sign-up → generic response, `onExistingUserSignUp` fires.
- `callbackURL` checked against `trustedOrigins`. Forgot always returns generic message. Reset GET redirects to `callbackURL?token=` or `?error=INVALID_TOKEN`.

| Flow | Method + path | Body / query |
|---|---|---|
| Sign up | `POST /sign-up/email` | `{name,email,password,callbackURL?}` |
| Sign in | `POST /sign-in/email` | `{email,password}` |
| Sign out | `POST /sign-out` | cookie |
| Verify | `GET /verify-email` | `?token&callbackURL` |
| Resend verify | `POST /send-verification-email` | `{email,callbackURL?}` |
| Forgot | `POST /request-password-reset` | `{email,redirectTo?}` |
| Reset link | `GET /reset-password/:token` | `?callbackURL` |
| Reset | `POST /reset-password` | `{newPassword,token}` |
| Session | `GET /get-session` | cookie |
| Name edit | Nest `PATCH /public-auth/me` | zod `{name}` only (do not expose raw `/update-user`) |

Do not expose: `/sign-in/social`, `/link-social`, `/change-email`, `/delete-user*`, `/list-sessions`, `/revoke-*`, `/verify-password`, `/refresh-token`, `/get-access-token`.

## 4. Topology and cookies

Repo facts: API has **no public domain** (`docker-compose.yml`); admin nginx proxies `/api/v1/auth/` same-origin; client already calls API server-side via `API_INTERNAL_URL` + `SSR_INTERNAL_SECRET`.

Recommended relay (`apps/client/src/app/api/auth/[...path]/route.ts`):
- Forward method, body, `cookie`, and `Origin`. Set `Origin` explicitly on server calls: Better Auth rejects missing Origin with `MISSING_OR_NULL_ORIGIN` (verified in `dist/api/middlewares/origin-check.mjs`).
- Add `x-internal-secret`. `redirect: 'manual'`, forward `Location`. Relay each `Set-Cookie` unchanged (host-only, no `Domain`).
- Same-origin cookies: `SameSite=Lax` works, no CORS. Keep `Secure` (dev `http://localhost` needs verifying).
- Server Components read session via Nest `GET /public-auth/me` (SSR guard + `PublicSessionGuard`), forwarded `cookie`, `cache: 'no-store'`.
- IP: Next passes real IP (`X-Real-Ip`) in a header the wrapper trusts only with a valid SSR secret; wrapper sets `x-forwarded-for` on `auth.api`. Do not rely on `TRUST_PROXY_HOPS` across two hops. Traefik header trust unverified (`deployment-guide.md` line 306).

## 5. Abuse protection

Ranked:
1. **Redis Lua fixed-window in Nest** (reuse `LoginIpRateLimiter`, prefix `public-auth:<action>`): sign-up per IP; resend and forgot per IP and per email hash. Shared across replicas.
2. **Built-in `rateLimit.customStorage.consume(key, rule)`**: 1.7 removed get/set storage in favour of atomic `consume`. Default storage is memory (per replica).
3. Rejected: database-backed rate limit (extra table).

Enumeration and timing:
- Found-user path sends mail → timing delta. Mitigation: `advanced.backgroundTasks.handler` so sends are not awaited.
- Do not copy admin hard per-account lockout (anyone can lock any public email). Use per-IP throttle + per-email soft delay.

## 6. Mail: inline vs BullMQ

Repo: no nodemailer/SMTP code yet; BullMQ infra exists (`apps/worker`, `packages/shared/src/queue-names.ts`).

| Option | Pros | Cons |
|---|---|---|
| A. BullMQ `public-mail` | Retries, durable, SMTP creds only in worker | New queue + processor; tokens in Redis until job removed (`removeOnComplete`, never log) |
| B. Inline nodemailer + `backgroundTasks` | Least code | Lost mail on crash, no retry, SMTP creds in API |

**Ranking: A.** Lost verification mail strands users. Use B only if worker wiring blocks the first spike.

Mailpit (`docker-compose.dev.yml`; pin tag, not checked here):
```yaml
  mailpit:
    image: axllent/mailpit:<pin-version>
    environment:
      MP_SMTP_AUTH_ACCEPT_ANY: 1
      MP_SMTP_AUTH_ALLOW_INSECURE: 1
    ports:
      - "127.0.0.1:${DEV_SMTP_PORT:-1025}:1025"
      - "127.0.0.1:${DEV_MAILPIT_UI_PORT:-8025}:8025"
```

## Trade-offs

| Dimension | Chosen | Alternative |
|---|---|---|
| Complexity | Nest wrapper + Next relay (medium) | Raw mount (less code, more allowlist upkeep) |
| Security/ops | Same-origin, SSR hop, no new public domain | CORS (bigger surface); Traefik path rule (unverified) |
| Adoption risk | 1.7.x; `customStorage` API changed in 1.7 | Community/abandonment not checked |

## Unresolved (nothing run; no external sources)

  1. Sign-up response parity (new vs duplicate) under `requireEmailVerification`.
  2. Do `auth.api.*` wrapper calls enforce Origin/`trustedOrigins`? If not, wrapper checks Origin itself.
  3. Email language (vi/en) and locale storage.
  4. Public password min length (admin floor 10; public 8?) and session lifetime/idle.
  5. Sign-up rate limit fail-open or fail-closed when Redis is down.
  6. CAPTCHA/Turnstile for sign-up and forgot: now or later?
  7. Prod SMTP provider, SPF/DKIM/DMARC; staging domains unverified.
  8. `PUBLIC_AUTH_SECRET` rotation via `BETTER_AUTH_SECRETS` (exists in 1.7.21)?

**Status:** DONE_WITH_CONCERNS
**Summary:** Separate `betterAuth` instance with `PUBLIC_AUTH_SECRET`, `cookiePrefix: 'kamito-public'`, camelCase `publicUser`/`publicSession`/`publicAccount`/`publicVerification` models, Nest wrapper behind SSR guard, Next.js same-origin relay, Redis rate limits, BullMQ mail queue. Option names verified against installed 1.7.21 source.
**Concerns/Blockers:** No external web sources. Enumeration parity, `auth.api` Origin behaviour, and Mailpit/nodemailer pins still need checks. Nothing run.
