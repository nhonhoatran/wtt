# Scout: client/API patterns for public accounts (2026-11-28)

## Client → API
- `apps/client/src/lib/api-client.ts:16-41` `publicGet()` server-only: `${API_INTERNAL_URL}/api/v1/public${path}` + `SSR_SECRET_HEADER`, `no-store`, `AbortSignal.timeout(API_FETCH_TIMEOUT_MS)`. Responses cached in SHARED Redis (`public-response-cache.ts`) → user data must NEVER go through `publicGet()`.
- `apps/client/src/lib/server-env.ts:14-23` env read per request; no `NEXT_PUBLIC_*`.
- Browser never calls API directly; API has no public domain.
- Only write flow = contact form: server action `app/[locale]/contact/actions.ts:17-57` (manual validation, honeypot `website`, `clientIp(headers())` → `x-verified-client-ip`, POST `/api/v1/public/contact` with SSR secret). Return `{status, message?, fieldErrors?}`; messages from `getDictionary(locale).contact.*`. Component `components/content/contact-form.tsx` ('use client', `useActionState`, role=status/alert, aria-invalid, `contact-form.module.css`).
- API side: `public-content.controller.ts:40-42` `@Public() @UseGuards(SsrInternalGuard)`; contact has Redis IP rate limit.

## proxy.ts / CSP
- `apps/client/src/proxy.ts`: CSP nonce, `Cache-Control: private, no-store` on HTML, locale redirect, per-IP page-view limiter + separate contact-POST limiter (regex hard-coded lines 49, 74-75), player slug 301. `/api/*` skip CSP/limiter except `/api/revalidate` host gate. Auth POSTs need a contact-style limiter branch.
- `lib/content-security-policy.ts:21-43`: `connect-src 'self'`, `form-action 'self'` → same-origin server actions/route handlers fit.
- Empty placeholder dirs exist: `app/api/v1/public-auth/[...path]/`, `components/auth/`, `apps/api/src/common/email/`, and `app/[locale]/{account,sign-in,sign-up,verify-email,forgot-password,reset-password}/`.

## i18n
- No library: `i18n/get-dictionary.ts` imports vi.json/en.json; `Dictionary = typeof vi`; `format()` for `{name}`. Locales `['vi','en']` default vi. Routes `app/[locale]/...`, same slugs both languages. `tests/i18n-keys.test.ts` enforces key parity. Account pages must be `noindex`, excluded from sitemap/robots; check `pageMetadata()`.

## UI
- Header `components/layout/site-header.tsx:13-42`, `.actions` (32-36: search, LocaleSwitcher, RegistrationButton), mobile `panelExtra` (28-31). Account link = fixed action, not nav key (`lib/nav-items.ts`).
- Layout `app/[locale]/layout.tsx:72-80` calls `await connection()` (dynamic per request).
- No shared Input/Button lib: global `.btn-primary` (`global.css:67-99`), `contact-form.module.css`, `components/common/*`. `packages/ui-tokens` = CSS tokens.

## Caching
- HTML per-request `private, no-store`; only API JSON cached in shared Redis. Per-user content OK if kept off `publicGet()`.

## API
- `bootstrap-app.ts`: prefix `api/v1`, trust proxy `TRUST_PROXY_HOPS`, Helmet, raw handlers mounted before init (35-37). No CORS, no cookie-parser.
- Global guards `auth.module.ts:32-35`: SessionGuard → MustChangePasswordGuard → PermissionGuard → StepUpGuard (bound to admin AUTH_INSTANCE). `@Public()` in `access-control/access-decorators.ts:14`; `SsrInternalGuard` in `common/guards/ssr-internal.guard.ts`.
- `common/security/trusted-origin.ts:33-37` only admin origin on writes.
- Env: `common/config/env-schema.ts` zod (helpers `requiredString`, `secretString`, `positiveInt`, `csvList` from `@kamito/shared`; `superRefine` 40-49). Also `apps/worker/src/worker-env.ts` and `docker-compose.yml` (lists every var).

## Worker / queues
- `packages/shared/src/queue-names.ts:2-9` queues; job names 22-27.
- Enqueue pattern `apps/api/src/modules/content/publishing-enqueue.service.ts:17-24` (`new Queue(..., {connection:{url, enableOfflineQueue:false, maxRetriesPerRequest:1}, prefix: QUEUE_PREFIX})`).
- Worker `apps/worker/src/main.ts:36-52` start/stop per queue; template `revalidate-worker.ts`; processors `apps/worker/src/processors/`. Rule `main.ts:13`: payloads carry ids only. bull-board auto-picks new QueueName.

## Infra
- `docker-compose.yml`: api `expose` only, no domain; client public domain; admin nginx proxies `/api/v1/{admin,auth,media}/` only (`docker/admin-nginx.conf:29-32`). `deployment-guide.md:277-291,428`.
- `docker-compose.dev.yml`: postgres, redis, s3 on 127.0.0.1; apps on host (API 3000, client 3001). No Mailpit yet.

## Tests
- API: vitest, `src/**/*.test.ts` + `test/**/*.e2e-spec.ts`, real Postgres/Redis. Kits `test/support/auth-test-kit.ts`, `public-api-kit.ts`. Templates: `auth.e2e-spec.ts`, `login-hardening.e2e-spec.ts`, `contact.e2e-spec.ts`, `express-router-allowlist.e2e-spec.ts`, `permission-coverage.e2e-spec.ts` (every route declares public or permission). `pnpm --filter @kamito/api test`.
- Client: vitest `tests/unit/**` (`proxy.test.ts`, `content-security-policy.test.ts`), `tests/i18n-keys.test.ts`; Playwright `tests/e2e/*.spec.ts` (template `content-contact.spec.ts`). `pnpm --filter @kamito/client test`.
