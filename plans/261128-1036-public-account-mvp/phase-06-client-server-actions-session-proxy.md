# Phase 06 — Client server actions, session, proxy, SEO (Wave 1)

**File ownership:** `apps/client/src/lib/public-auth/*` (all except `auth-action-state.ts`), `apps/client/src/proxy.ts`, `apps/client/src/lib/public-contact-rate-limit.ts`, `apps/client/src/lib/page-metadata.ts`, `apps/client/src/app/robots.ts`, `apps/client/tests/unit/{proxy,page-metadata,sitemap}.test.ts`, `apps/client/tests/unit/public-auth-*.test.ts`; deletes empty `apps/client/src/app/api/v1/` tree.
**Must not touch:** `vi.json`/`en.json` (P03), `components/**` (P07), `app/[locale]/**` (P07 layout, P08 pages).

## Context Links
- `apps/client/src/app/[locale]/contact/actions.ts` (action pattern), `lib/api-client.ts` (fetch pattern), `lib/server-env.ts`, `lib/public-rate-limit.ts` (`clientIp`), `lib/public-contact-rate-limit.ts`, `proxy.ts`, `lib/content-security-policy.ts`, `app/robots.ts`, `lib/sitemap.ts:15`
- [scout](../reports/scout-261128-1309-public-account-client-api.md) §Client→API, §proxy

## Overview
Priority P1. Status: done, verified locally 2026-11-28 (not committed). Post-review fixes: C1 (three actions made `async`, Next SWC transform failed without it), N6 (relay cookies always HttpOnly/SameSite=Lax/Secure, no Domain; test added). Known limit: N1 (proxy auth-POST ceiling misses `Next-Action` POSTs to non-auth paths; accepted). Server-only layer: API caller, Set-Cookie relay, session reader, 8 server actions, proxy limiter + noindex header, noindex metadata helper, robots rules.

## Consumes (Wave 0)
- C1 routes + zod bodies, C2 (`PUBLIC_AUTH_SEGMENT`, `PUBLIC_SESSION_COOKIE`, `VERIFIED_CLIENT_IP_HEADER`, `PUBLIC_AUTH_PAGES`, `PUBLIC_AUTH_PAGE_POST_LIMIT`) from `@kamito/shared` ([P01](phase-01-db-schema-and-shared-contracts.md#contract-c1-http-api)).
- C5 `AuthActionState`/`AuthAction`, C6 `auth.*` dictionary ([P03](phase-03-client-i18n-and-action-contract.md)).
- Env (existing): `API_INTERNAL_URL`, `SSR_INTERNAL_SECRET`, `API_FETCH_TIMEOUT_MS`, `PUBLIC_SITE_URL`.

### Contract C7 (produced here, consumed by P08 pages)
| Export | File | Signature |
|---|---|---|
| `signUpAction`, `signInAction`, `signOutAction` | `lib/public-auth/auth-actions.ts` | `AuthAction` |
| `verifyEmailAction`, `resendVerificationAction`, `forgotPasswordAction`, `resetPasswordAction` | `lib/public-auth/email-token-actions.ts` | `AuthAction` |
| `updateNameAction` | `lib/public-auth/account-actions.ts` | `AuthAction` |
| `getPublicSession()` | `lib/public-auth/public-session.ts` | `() => Promise<PublicAccountUser \| null>` (React `cache`) |
| `noindexPageMetadata(title)` | `lib/page-metadata.ts` | `(title: string) => Metadata` with `robots:{index:false,follow:false}` |
Every action reads `locale` from a hidden `locale` field (`vi` default) and returns copy from `getDictionary(locale).auth`.

## Key Insights
- No catch-all route handler: server actions cover every browser interaction (email links open pages; token is read client-side from the fragment and posted by a form). Removing the empty `app/api/v1/public-auth/[...path]/` keeps default-deny.
- Next server actions enforce Origin = Host → CSRF covered; CSP `form-action 'self'`/`connect-src 'self'` unchanged.
- `redirect()` throws `NEXT_REDIRECT`; call it **outside** `try/catch`.
- Only the public session cookie is forwarded to the API (never the whole `cookie` header).
- Session data never passes through `publicGet()`/shared Redis cache.

## Requirements
- Functional: actions per C7 mapping API results: 202 → success copy; 401 → `signIn.invalid`; 403 `EMAIL_NOT_VERIFIED` → `{status:'error', code}`; 400 `INVALID_TOKEN` → `{code}`; 422 → fieldErrors; 429 → `common.rateLimited`; 503/other/network → `common.unavailable`/`common.error`. Honeypot `website` non-empty → success without API call (sign-up, resend, forgot). `clientIp()==='unknown'` → `common.error`.
- Redirects: sign-in/verify success → `/{locale}/account`; reset success → `/{locale}/sign-in?reset=1`; sign-out → `/{locale}`.
- Proxy: POST to `/(vi|en)/(account|sign-in|sign-up|verify-email|forgot-password|reset-password)/?` uses the Redis limiter with bucket `auth` and `PUBLIC_AUTH_PAGE_POST_LIMIT`; 429 text vi/en inline. GET/HEAD on those paths add `X-Robots-Tag: noindex, nofollow`. Matcher keeps them covered.
- Robots: `disallow` adds the 12 locale paths; sitemap unchanged (test asserts absence).

## Architecture
```
form (P07) ─action─▶ auth-actions.ts ─ readAuthForm (zod from shared) ─▶ callPublicAuth(route,{body,ip,sessionCookie})
                         ◀─ Response ─ relaySetCookies(response) → cookies().set/delete (host-only, name must start "__Secure-kamito-public.")
page (P08) ─▶ getPublicSession(): no cookie → null (no fetch); else GET /me (no-store) 200 → user, 401 → null, other → throw
```
Files: `public-auth-api.ts` (`import 'server-only'`), `relay-set-cookie.ts` (parse `getSetCookie()` strings; drop `Domain`; map `Max-Age`, `Expires`, `Path`, `HttpOnly`, `Secure`, `SameSite`), `auth-form-fields.ts` (FormData → zod → `fieldErrors` with dictionary messages), `public-session.ts`, three action files.

## Related Code Files
- Create: `lib/public-auth/{public-auth-api,relay-set-cookie,auth-form-fields,public-session,auth-actions,email-token-actions,account-actions}.ts`; `tests/unit/public-auth-relay-set-cookie.test.ts`, `public-auth-form-fields.test.ts`, `public-auth-robots.test.ts`
- Modify: `proxy.ts`, `lib/public-contact-rate-limit.ts` (optional `bucket: 'contact' | 'auth' = 'contact'` → key `${prefix}:${bucket}:…`), `lib/page-metadata.ts`, `app/robots.ts`, `tests/unit/{proxy,page-metadata,sitemap}.test.ts`
- Delete: `apps/client/src/app/api/v1/` (empty dirs only)

## Implementation Steps
1. `public-auth-api.ts`: URL `${apiInternalUrl}/${API_GLOBAL_PREFIX}/${PUBLIC_AUTH_SEGMENT}/${route}`; headers SSR secret, `content-type`, `VERIFIED_CLIENT_IP_HEADER`, `cookie: ${PUBLIC_SESSION_COOKIE}=<v>` when present; `cache:'no-store'`, `redirect:'manual'`, timeout.
2. `relay-set-cookie.ts` + unit test (attributes, `Max-Age=0` → delete, foreign cookie name ignored, `Domain` dropped).
3. `auth-form-fields.ts` + unit test (trim/lowercase email, password bounds 8/128, name bounds, locale fallback).
4. `public-session.ts` with `cache()`.
5. Actions (three files, each <200 lines).
6. `noindexPageMetadata` + test case.
7. Proxy branch + `X-Robots-Tag`; extend `proxy.test.ts` (auth POST limited with 429 after N, GET carries header, contact branch unchanged, non-auth pages unchanged).
8. `robots.ts` + `public-auth-robots.test.ts`; `sitemap.test.ts` asserts no auth path.
9. Delete empty `app/api/v1/`.
10. `pnpm --filter @kamito/client typecheck && lint && test`.

## Todo List
- [x] API caller, cookie relay (+test), form fields (+test), session reader
- [x] 8 actions in 3 files
- [x] noindex metadata helper (+test)
- [x] proxy limiter + X-Robots-Tag (+tests), contact limiter bucket param
- [x] robots + sitemap tests; empty api dir removed
- [x] Client unit suite green

## Success Criteria
- [x] `pnpm --filter @kamito/client test` (227/227) and `typecheck` (18/18) pass.
- [~] Proxy tests (31st auth POST → 429; `X-Robots-Tag` on GET; CSP self-only): `proxy.test.ts` in green suite; assertions not re-read in this sync. Verify before closing.
- [x] CSP enforce spec 6/6 (2026-11-28, `CSP_MODE=enforce`, `next start`).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Proxy 429 on a server-action POST surfaces as a client exception | M×L | Same behaviour as contact today; P07 form wraps action in try/catch like `ContactForm` |
| `redirect()` swallowed by catch | M×M | Code rule in Key Insights; P08 e2e asserts landing URL |
| Cookie relay mis-parses `Expires` with commas | L×M | Use `getSetCookie()` (already split), unit test with real Better Auth header captured from P04 e2e output format |
| Shared limiter key change breaks contact | L×M | Default bucket `contact` keeps key identical; contact tests unchanged |

## Security Considerations
- Only `__Secure-kamito-public.*` cookies relayed or forwarded; host-only (no `Domain`).
- `server-only` import prevents bundling the SSR secret into client JS.
- Session reads bypass every shared cache; HTML already `private, no-store`.

## Next Steps
Feeds 08 (pages import C7) and 09. Rollback: revert commit.
