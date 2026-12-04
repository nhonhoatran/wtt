# Code review: P01c public accounts master switch (b2e2b48 on af69306)

Score **8.5/10**. Verdict: **approve, no blockers.** Two Important items to fix or accept before landing.

## Verified
- **API coverage is complete.** There are 5 controllers. `PublicAuthController` has 9 routes. Its class guard is `SsrInternalGuard, PublicAccountsOpenGuard`, and only `signOut` carries `@AllowWhenPublicAccountsClosed`. `me` GET/PATCH run `PublicSessionGuard` at method level, which is after the class guards, so the switch is checked before the session lookup. The account controllers (claims, matches, registrations, receipts) all use `PublicAccountRoute()` with the order SSR → open → session. All 10 account routes plus the 9 auth routes are enumerated in `public-accounts-switch.e2e-spec.ts`.
- **No path around Nest.** Nothing else reaches Better Auth: the public Better Auth instance is never mounted (`public-auth-instance.ts:9`), and the admin raw handler only allows `/auth/sign-in` and `/auth/sign-out` on the admin instance. No other module uses `PublicSessionGuard` or `PublicUserId`.
- **Order before session and body.** The receipt upload stream is still unread when the guard throws. The SSR check stays first (tested: `SSR_ONLY`).
- **Default stays as before.** The default is true. `AppSettingsService.get` does one primary-key read per visitor request. `/site` reads the switch in the same `getMany` and is tag-cached, and `settings.update` enqueues a revalidation.
- **Client.** If `/site` fails, the client falls back to the registry default (open). The header bar and panel links, the CTA and all 7 pages are gated. The gate runs before `getPublicSession`. `generateMetadata` makes no API call, so pages stay noindex. robots and proxy are unchanged. There are no leftover links in the footer, nav item keys, sitemap or other components.
- **Copy.** vi and en have the same keys (3 auth keys and 1 account-error key).
- `visitor-errors.ts` had to change: `Record<PublicAccountErrorCode, …>` must cover every code.
- `public-accounts-closed-gate.tsx` is a reasonable extra file: it removes the same code from 7 pages.
- Nothing was deleted. `public-auth-instance.ts`, `public-session.guard.ts`, admin and worker are untouched.
- **Tests I ran in the worktree:** API `public-accounts-switch` and `public-site` e2e, 15/15 pass.

## Important
1. **A stale `/site` cache shows the error page to visitors who still have a session cookie.**
   - Where: `apps/client/src/lib/public-auth/public-session.ts:16` and `apps/client/src/lib/public-account/account-loaders.ts:24`.
   - Both throw on any answer that is not OK and not 401. In 3 situations the gate says "open" while the API answers 403 `PUBLIC_ACCOUNTS_CLOSED`:
     - the window between flipping the switch and the tag revalidation;
     - a lost revalidation, which lasts up to `PUBLIC_REVALIDATE_SECONDS` (300 by default);
     - `/site` down, which falls back to open.
   - In those windows a visitor with a session cookie who opens `/sign-in`, `/sign-up`, `/forgot-password` or `/account` lands on the error boundary instead of the notice.
   - The checklist ("Known edges") accepts only the `/account` loader race. It says forms show the closed message, which is true only for visitors with no cookie.
   - Fix: on 403 with that code, have `getPublicSession` return null, or throw a typed error that the page turns into `closedAccountsNotice`. Another option is to accept this explicitly in the docs.
2. **Playwright: the global switch races other specs when run locally.**
   - Where: `apps/client/tests/e2e/public-accounts-switch.spec.ts:4-6`.
   - `playwright.config.ts:32` sets `workers: 2`. Skipping the mobile project does not stop another worker from running `public-account`, `online-registration`, `account-my-matches` or the registration-payment specs while the switch is off. Sign-in and register in those specs would then fail.
   - CI uses `--workers=1` (`ci.yml:286`), and the phase Checks command does too, so this is only a risk for local or gate runs.
   - Fix: state the `--workers=1` requirement in the spec comment, or make sure the gate runs with it.

## Nits
- `public-accounts-open.guard.ts:12` and the docs say the guard runs before body parsing. Express's JSON parser actually runs before guards: the guard runs before validation and before Better Auth. A malformed JSON body gets a 400, not a 403. This is harmless, but the wording should change.
- `packages/shared/src/public-auth-settings.ts:1` has `import { z } from "zod"` in double quotes. The other shared files use single quotes.
- `apps/api/test/public-site.e2e-spec.ts` is now 201 lines.
- A visitor route added later with a bare `@UseGuards(PublicSessionGuard)` would skip the switch. A small metadata test over the visitor controllers would catch that (optional).
- `docs/online-registration.md` has no pointer to the switch or to the ops rule "close only when nothing awaits payment" (optional).

## Unresolved questions
- Does the regression gate run the client Playwright suite with `--workers=1`?
