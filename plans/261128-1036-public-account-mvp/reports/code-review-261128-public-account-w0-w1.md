# Code Review: public-account MVP (W0-W1), security-first

Date: 2026-11-28 | Reviewer: code-reviewer | Mode: read-only | **Score: 7/10**

## Scope
- API `apps/api/src/modules/public-auth/**` (12 files), env-schema, app.module, e2e specs + kit
- Shared contract/settings/mail-job/queue-names/barrel; Prisma schema + migration `20261128130000_add_public_auth`
- Worker `public-mail-worker.ts`, `public-mail/**`, env, main
- Client `lib/public-auth/**`, `components/auth/**`, proxy, contact limiter, robots, header, layout
- Infra: compose, .env.example, CI, turbo, admin-full-flow contract
- Excluded: new page files, Playwright specs, docs/**
- LOC: about 1.9k new, 0.5k changed. All files under 200 lines.

## Verification run
- API unit `src/modules/public-auth`: 6/6 pass. Worker `public-mail` + env: 25/25 pass. Client relay/form/proxy: 32/32 pass.
- API e2e `public-auth-*`: 10 pass, 6 fail. All 6 fail with "no VERIFY_EMAIL/RESET_PASSWORD mail row". That is because the other agent's live worker (pid 8476, same QUEUE_PREFIX) consumed and deleted the outbox rows. It is an environment race, not a product bug (see N13).
- Ran the Next 16.4.5 SWC server-actions transform directly on the action files. Result is C1.
- Read the Better Auth 1.7.21 sources: sign-up duplicate path, verify-email, resend (500 ms floor), request/reset password, getSession error path.

## Critical (blocking)
**C1. `next build` fails: three server actions are not async functions.** Locations: `apps/client/src/lib/public-auth/account-actions.ts:8` (`updateNameAction`) and `email-token-actions.ts:27,35` (`resendVerificationAction`, `forgotPasswordAction`). They are `const X: AuthAction = (_p, fd) => runAuthAction(...)`. The SWC transform reports `x Server Actions must be async functions.` (reproduced). The account, verify, sign-up, sign-in and forgot pages import these files, so the build or dev compile breaks. Fix: `export const updateNameAction: AuthAction = async (_previous, formData) => runAuthAction(...)`, and the same for the other two. `auth-actions.ts` and `contact/actions.ts` transform cleanly.

## Important
**I1. A broken DB or auth backend is shown to the user as "signed out".** At `apps/api/src/modules/public-auth/public-session.guard.ts:20-24`, Better Auth `getSession` throws `INTERNAL_SERVER_ERROR` on a DB failure (`session.mjs:229-232`). The guard `.catch(() => null)` and then throws 401. In `apps/client/src/lib/public-auth/public-session.ts:15`, 401 means null, so the account page sends a signed-in visitor to sign-in, and update-name reports "unauthorized". This is exactly the masking that `public-session.ts:8-9` says it prevents. Fix: in the catch, `throw new ServiceUnavailableException({ code: 'SERVICE_UNAVAILABLE', ... })`. Use 401 only when `found` is null or unverified. Add an e2e case with the guard's `getSession` stubbed to throw, expecting 503.

**I2. Rate limits can be bypassed by rotating IPv6 addresses.** `auth-action-runner.ts:60` sends the raw `clientIp()` and `public-auth-rate-limiter.service.ts:47` hashes the raw string. A single /64 gives 2^64 identities for the sign-up (fail-closed), mail and sign-in buckets. Only the proxy ceiling uses `rateLimitKey` (/64), and that ceiling is 30/min, about 43k/day, and can be bypassed (N1). Scenario: a bot on one IPv6 /64 mass-creates accounts, sends unlimited resend/forgot requests, and credential-stuffs sign-in with no API limit applying. Fix: normalise in the API, which is the trust boundary. Move `rateLimitKey` (v4 as-is, v6 to its /64) into `@kamito/shared` and call it in `hit()` before hashing, or in `requireIp`.

**I3. The display name lets attackers put their own text into mail sent from the site's domain.** At `apps/worker/src/public-mail/public-mail-templates.ts:139,176-179`, the attacker-chosen `name` (120 chars, any characters, `contract.ts:60`) is placed in the greeting of a verification mail sent to any address the attacker types in. Example: sign up `victim@x` with name `"your account is locked, call +84... / visit evil.example"`. HTML escaping stops markup but not phishing text or URLs, and mail clients auto-link URLs in the text part. With I2 this turns into spam or harassment relayed through your SMTP reputation. Fix (any one): leave the name out of verification and reset mails (a generic greeting is enough), or restrict `nameSchema` to letters, spaces and `.'-` and reject URLs and `@`. Also consider a 24 h per-address cap on top of the current 3 per 15 min (288/day per victim at defaults).

**I4. Outbox token rows can stay in the DB indefinitely.** The schema comment (`public-auth.prisma:68`) says rows are "deleted after send or expiry". In practice expiry is only handled when a job runs (`public-mail-processor.ts:38-41`). Rows are orphaned when:
- the API crashes between `create` and `queue.add` (`public-mail-enqueue.service.ts:40-45`);
- the job is lost (Redis flush or eviction);
- the fire-and-forget final-failure cleanup fails (`public-mail-worker.ts:44`).

These rows hold plaintext live tokens and end up in DB backups. Fix: add a repeatable worker job (for example hourly) running `publicAuthMail.deleteMany({ where: { expiresAt: { lt: new Date() } } })`, plus `@@index([expiresAt])`. The same sweep can delete expired `PublicSession` and `PublicVerification` rows, which Better Auth never cleans up.

**I5. SMTP error text can leak recipient addresses into Redis and bull-board.** `public-mail-processor.ts:50` lets nodemailer errors propagate. Their messages often contain the recipient (for example `550 5.1.1 <user@x>: Recipient address rejected`). BullMQ stores `failedReason` and the stacktrace for 7 days (`public-mail-job.ts:156`). The `public-mail` queue appears in bull-board (`bull-board-mount.ts:49`, `Object.values(QueueName)`), so any `queues.read` user sees the PII. Fix: wrap the send, e.g. `try { await deps.sendMail(...) } catch (e) { const err = new Error('smtp send failed'); (err as any).code = safeErrorSummary(e).code; throw err; }`.

## Nits / informational
- **N1.** `proxy.ts:58`: the auth POST ceiling only applies to `AUTH_PAGE_PATH`. A server action can be invoked by POSTing a `Next-Action` header to any page path (Next forwards it to the worker that owns it), and those POSTs fall into the generic page budget. Fix: `const authPost = request.method === 'POST' && (AUTH_PAGE_PATH.test(pathname) || request.headers.has('next-action'))`.
- **N2.** `components/auth/use-auth-action.ts:10-11` catches every rejection. Next 16 rejects the action promise with a redirect error on `redirect()` (`server-action-reducer.js:243-254`), so state briefly becomes `common.error` on sign-in, verify, reset and sign-out while navigation still happens. Fix: rethrow when `isRedirectError(e)`, or use `unstable_rethrow(e)`.
- **N3.** Sign-up timing differs between a new email (scrypt + createUser + linkAccount + tx) and a duplicate (scrypt only; `sign-up.mjs:200` vs `220-246`). The gap is small but measurable over many samples. Fix: add a constant floor in `PublicAuthService.signUp`, about 600 ms, like Better Auth's resend floor.
- **N4.** `PublicSession.ipAddress` stores the raw client IP (PII under Decree 13) for 30 or more days, and nothing reads it. Consider `advanced.ipAddress.disableIpTracking: true` (check the option exists in 1.7.21), or rely on the I4 sweep.
- **N5.** There is no `import 'server-only'` in `lib/public-auth/public-auth-api.ts`, `auth-action-runner.ts` or `public-session.ts`. The secret would not be inlined (it is not `NEXT_PUBLIC_`), but the guard turns an accidental client import into a build error.
- **N6.** `relay-set-cookie.ts:35` defaults `httpOnly: false`. Force `true` for names ending in `.session_token` so the cookie stays protected even if upstream drifts.
- **N7.** Sign-in is throttled per IP only, with no per-account throttle, and fails open during a Redis outage (a documented choice). This allows distributed credential stuffing. Consider a per-email counter (hashed) on failed sign-in.
- **N8.** TTLs are duplicated: `public-mail-enqueue.service.ts:12` and `public-auth-instance.ts:12-13`. Export them once.
- **N9.** The comment at `public-mail-job.ts:151` ("caller answers 503") is wrong. Enqueue is fire-and-forget: the API answers 202 and silently drops the mail when the queue's Redis is down.
- **N10.** `failed()` logs `safeErrorSummary(call.json)`, which is always `UnknownError`. Log an allow-listed `call.json.code` instead. Name length is `min(1)` in zod but `minLength=2` in the UI. `proxy.ts:13` has `=(path`.
- **N11.** `privacyAcceptedAt` is recorded without a policy version or hash, so you cannot prove which text was accepted. Add `privacyPolicyVersion` later if counsel requires it.
- **N12.** Deploy impact: `docker-compose.yml` now hard-requires `PUBLIC_AUTH_SECRET`, `SMTP_HOST`, `SMTP_PORT` and `MAIL_FROM` (`:?`). Existing environments will fail to boot until these are set. Put this in the release notes.
- **N13.** The e2e `latestMail` (`test/support/public-auth-kit.ts:64-77`) races any worker on the same `QUEUE_PREFIX`. Use a per-run prefix, or pause the public-mail queue in `beforeAll`.
- **N14.** Account pre-hijack is possible, with low impact (spectator data only). An attacker signs up `victim@x` with their own password. If the victim clicks the verify mail they are auto-signed-in, and the attacker's password still works until the victim resets it. Mitigation: `onExistingUserSignUp` or a notice in the mail, or require setting a password on first verification.

## Edge cases checked: OK
- Admin and public isolation: separate secret, tables, cookie name and prefix. The public instance is never mounted (e2e probes return 404). Admin `modules/auth/**` is untouched. Nine handlers all have `SsrInternalGuard` plus `@Public`.
- Cookies: relayed host-only (Domain dropped), always Secure; only `__Secure-kamito-public.*` names pass through. The API emits HttpOnly, Secure and SameSite=Lax. The session is a fixed 30 days (`disableSessionRefresh`).
- No callbackURL or redirectTo reaches Better Auth. All client redirects are fixed locale paths, so there is no open redirect.
- Tokens: queue payload carries only the id; the link uses a URL fragment that is stripped with `replaceState`; nodemailer logging is off; the Better Auth logger drops messages. Verification needs an explicit button press, so mail scanners cannot trigger it.
- Enumeration: sign-up, resend and forgot always return 202 (Better Auth gives a generic duplicate body; resend has a 500 ms floor; forgot does a dummy lookup). Sign-in returns 403 only after the password is correct.
- CSRF: Next server-action Origin check plus SameSite=Lax. Better Auth origin and CSRF checks are explicitly on.
- Validation: zod at both the client action and the API, lowercased and trimmed email, max lengths, `.strict()` on PATCH, honeypot handled. Consent is stamped by a hook with `input:false`, and `acceptPrivacy` must be literally true.
- Migration is additive only (new tables, enum, FKs, indexes) and ordered after `20261127110000`.
- The shared barrel adds only zod and constant modules, so no Node-only code reaches client bundles.

## Positive observations
Clean in-process wrapper that never mounts Better Auth; consistent status normalisation; PII-safe logging throughout; outbox pattern with dedup by `jobId`; a fail-open vs fail-closed choice made explicitly per bucket; strong isolation tests (router allowlist, guard coverage).

## Recommended actions (in order)
1. C1: add `async` to the three actions, then run `pnpm --filter client build`.
2. I1: return 503 from `PublicSessionGuard` on lookup errors.
3. I2: normalise IPv6 to /64 in the API limiter.
4. I3: drop the name from mails or restrict its charset; add a daily per-address cap.
5. I4 and I5: add the expired-row sweeper and index; sanitise SMTP errors before BullMQ stores them.
6. Nits N1, N2 and N6 are cheap hardening.

## Metrics
Type coverage: strict TS, with `any` absent in reviewed code. Unit tests: 63 targeted pass; e2e 10/16, with failures caused by the environment race. Lint: not run (concurrent agents).

## Unresolved questions
- Is `advanced.ipAddress.disableIpTracking` available in better-auth 1.7.21?
- Product decision on per-account sign-in throttling and on the pre-hijack mitigation (N7, N14).

## Fixes applied (2026-11-28)
All findings verified against code before fixing; none were wrong.
- **C1**: fixed earlier (async actions).
- **I1** fixed: `apps/api/src/modules/public-auth/public-session.guard.ts:20-24` throws 503 `SERVICE_UNAVAILABLE` on lookup error; missing/unverified stays 401. Client `lib/public-auth/public-session.ts:15-16` already maps only 401 to null and throws on other non-ok (503 reaches the error boundary), unchanged. Test: new `public-session.guard.test.ts` (503 vs 401 vs ok).
- **I2** fixed: `rateLimitKey` moved to `packages/shared/src/rate-limit-key.ts` (new subpath export `@kamito/shared/rate-limit-key`, because it needs `node:net` and the barrel is browser-safe). Client duplicate deleted from `public-rate-limit.ts`; `public-contact-rate-limit.ts` and client tests import the shared one. API `public-auth-rate-limiter.service.ts` `enforce()` keys by `rateLimitKey(ip)`. Tests: `rate-limit-key.test.ts`, plus a Redis test in `public-auth-rate-limiter.test.ts` (same /64 shares a bucket, other /64 and IPv4 separate).
- **I3** fixed: `apps/worker/src/public-mail/public-mail-templates.ts` no name parameter; generic greeting ("Hello," / "Xin chào,"); `public-mail-processor.ts:49` updated; tests updated (name-escape test replaced by a generic-greeting test).
- **I4** fixed: `PUBLIC_AUTH_RETENTION_JOB` in `packages/shared/src/queue-names.ts`; `apps/worker/src/public-mail/public-auth-expiry-sweep.ts` deletes expired PublicAuthMail/PublicSession/PublicVerification rows; scheduled hourly on the publishing queue next to contact retention in `publishing-worker.ts`. `@@index([expiresAt])` on all three models; migration `20261128140000_public_auth_expiry_indexes` (generated with `migrate diff`, applied with `migrate deploy`, client regenerated). Real-DB test `public-auth-expiry-sweep.test.ts`. Note: the sweep deletes any expired row, so counts in the test are lower bounds; presence checks are exact for rows the test created.
- **I5** fixed: `public-mail-processor.ts` send step rethrows `Error('public mail send failed (<allow-listed code>)')` with no cause, recipient or server text (uses `safeErrorSummary`). Test added with a recipient-bearing SMTP error.
- **N2** fixed: `apps/client/src/components/auth/use-auth-action.ts` calls `unstable_rethrow(error)` (exported by Next 16.4.5). Test `tests/unit/use-auth-action.test.ts` (success, generic error, real `redirect()` is rethrown).
- **N6** fixed: `apps/client/src/lib/public-auth/relay-set-cookie.ts` always HttpOnly, SameSite=Lax, Secure, no Domain; upstream attributes for those are ignored. Test added.
- **A11y** fixed: `components/auth/auth-field.tsx` now renders `<div><label htmlFor>` with hint and error outside the label, both in `aria-describedby`. `tests/e2e/public-account.spec.ts:30,110` use `getByLabel` for password fields (not run; tester will).
