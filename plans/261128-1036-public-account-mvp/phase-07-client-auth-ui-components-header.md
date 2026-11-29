# Phase 07 — Client auth UI components + header (Wave 1)

**File ownership:** `apps/client/src/components/auth/**`, `apps/client/src/components/layout/site-header.tsx`, `apps/client/src/components/layout/header.module.css`, `apps/client/src/app/[locale]/layout.tsx`, `apps/client/tests/unit/site-chrome.test.ts` (only if the new prop needs it)
**Must not touch:** `lib/public-auth/*` (P06; except importing types from `auth-action-state.ts`), i18n JSON (P03), page routes (P08).

## Context Links
- Patterns: `components/content/contact-form.tsx` + `contact-form.module.css` (useActionState, role=status/alert, aria-invalid, honeypot), `app/[locale]/global.css:67-99` (`.btn-primary`), `components/layout/site-header.tsx:28-36` (`panelExtra`, `.actions`), `components/layout/registration-button.tsx`
- [scout §UI](../reports/scout-261128-1309-public-account-client-api.md)

## Overview
Priority P1. Status: done, verified locally 2026-11-28 (not committed). Post-review fixes: N2 (`use-auth-action.ts` calls `unstable_rethrow`, so redirects no longer flip state to error; test `use-auth-action.test.ts`), a11y (`auth-field.tsx` label/hint/error wiring, password fields via `getByLabel`). Presentational client components for every auth screen, each taking its server action as a prop (dependency injection), plus the header account link. Compiles without P06: only types from C5 are imported.

## Consumes (Wave 0)
- C5 `AuthAction`, `AuthActionState`, `IDLE_AUTH_STATE` (`lib/public-auth/auth-action-state.ts`), C6 `Dictionary['auth']`, `t.nav.account|signIn` ([P03](phase-03-client-i18n-and-action-contract.md)).
- C2 `PUBLIC_SESSION_COOKIE`, `PUBLIC_PASSWORD_MIN/MAX`, `PUBLIC_NAME_MAX`, `PUBLIC_EMAIL_MAX`, `PublicAccountUser` ([P01](phase-01-db-schema-and-shared-contracts.md)).

### Contract C8 (produced here, consumed by P08 pages)
All `'use client'`, props `{ locale: Locale; copy: Dictionary['auth']; action: AuthAction }` plus:
| Component | Extra props |
|---|---|
| `SignInForm` | `resendAction: AuthAction`, `resetDone?: boolean` |
| `SignUpForm` | `resendAction: AuthAction` |
| `ResendVerificationForm` | — |
| `ForgotPasswordForm` | — |
| `VerifyEmailForm` | `resendAction: AuthAction` |
| `ResetPasswordForm` | — |
| `AccountPanel` | `user: PublicAccountUser`, `signOutAction: AuthAction` (`action` = update name) |
`SiteHeader` gains optional `signedIn?: boolean` (default `false`).

## Key Insights
- Header label from **cookie presence only** (no API call on every page): `signedIn ? nav.account → /account : nav.signIn → /sign-in`. A stale cookie just lands on `/account`, which redirects to sign-in (P08). Layout already dynamic (`connection()`).
- Token arrives in `location.hash` (`#token=`); read once on mount, put into a hidden input, strip with `history.replaceState`. `<noscript>` shows `auth.common.jsRequired`.
- No new UI library; CSS modules + existing tokens + `.btn-primary`.

## Requirements
- Functional: forms per C8; `SignInForm` shows `ResendVerificationForm` (prefilled email) when `state.code === 'EMAIL_NOT_VERIFIED'`; verify/reset show "request new link" path on `INVALID_TOKEN` or missing token; success messages `role="status"`, errors `role="alert"`, field errors linked by `aria-describedby`, `aria-invalid`.
- Sign-up privacy consent: required checkbox `acceptPrivacy` (value `true`), label from `auth.signUp.privacyLabel` with `{link}` → `<Link href="/{locale}/pages/{PUBLIC_PRIVACY_PAGE_SLUG}" target="_blank" rel="noopener">`; field error `auth.validation.privacyRequired` with `aria-invalid`/`aria-describedby`. Not pre-checked.
- Inputs: `autoComplete` (`email`, `current-password`, `new-password`, `name`), `minLength/maxLength` from C2, `required`, hidden `locale`, honeypot `website` on sign-up/resend/forgot.
- Non-functional: each file <200 lines; works at 390 px; keyboard-only usable; contrast via existing tokens.

## Architecture
```
components/auth/
  use-auth-action.ts        useActionState + try/catch → { status:'error', message: copy.common.error } (like ContactForm.safeSubmit)
  auth-field.tsx            label + input + error span (ids, aria-*)
  honeypot-field.tsx        hidden "website" input (copied from ContactForm markup)
  use-fragment-token.ts     reads #token once, strips hash
  sign-in-form.tsx · sign-up-form.tsx · resend-verification-form.tsx · forgot-password-form.tsx
  verify-email-form.tsx · reset-password-form.tsx · account-panel.tsx
  auth-form.module.css      `composes:` field/control/error/success from ../content/contact-form.module.css; adds card layout only
layout.tsx: signedIn = (await cookies()).has(PUBLIC_SESSION_COOKIE) → <SiteHeader signedIn />
site-header.tsx: link in `.actions` (class accountBar) and in `panelExtra` (class accountPanel)
```

## Related Code Files
- Create: files listed under `components/auth/`
- Modify: `site-header.tsx`, `header.module.css`, `app/[locale]/layout.tsx`; `tests/unit/site-chrome.test.ts` only if it renders `SiteHeader` props
- Delete: none (reuses empty `components/auth/`)

## UI checklist (ui-consistency:finding-patterns)
Auth pages against **form page** (my name: a page whose content is one form that submits; the project has no folder or word for it). Reference: the contact page + `ContactForm`, chosen at level 7 as the only page rendering a submitting form. 1 member of 2 candidates; `filter-form` removed (a GET search filter, not a submitting form). Bound: apps/client + packages/ui-tokens. Read 2026-11-28.
**Family of one:** lines taken from contact are that page's own way, not counted conventions. Project-wide counts are over the 24 `app/[locale]/**/page.tsx`. What is particular to contact cannot be separated out, because nothing repeats.

- [x] page holder — `<main id="content" className="container">` — 15 of 24 pages write it directly. The other 9 go through EventShell/ContentLayout, which don't apply here. Search: `id="content"`, `className="container"` over the page files.
- [x] title — `<h1 className="page-title">` then a `<p>` description, contact's order — `.page-title` in 9 of the 11 pages that write their own `<h1>`. No card or panel around the form: contact has none (the reference's shape), so the "card layout" in Architecture is dropped.
- [x] metadata — `pageMetadata(locale, path, …)`, the shared piece (15 of 24), plus P06's noindex helper.
- [x] form — `<form action>` driven by `useActionState`, try/catch → generic error state, via `use-auth-action.ts` — contact's own way. Validation uses the platform's attributes (`required`, `type=email`, `minLength`/`maxLength`, `autoComplete`) plus server `fieldErrors`; no client validation library.
- [x] field — `<label>` wraps text + control + error `<span>`; `.field`/`.control`/`.error` come from `../content/contact-form.module.css` via `composes:` and are never re-declared — contact's own way. Lives in `components/auth/auth-field.tsx` + `honeypot-field.tsx`, used only by the auth forms. ContactForm is unchanged. Decided by the user on 2026-11-28.
- [x] privacy checkbox — none anywhere in client (`type="checkbox"` → 0). Native `<input type="checkbox" name="acceptPrivacy" value="true" required>` inside its `<label>`. Its link uses `.text-link`, with a `.visually-hidden` "(opens in new tab)" note. P06 returns its error as a form-level `message` (`validation.privacyRequired`) with no `fieldErrors`, so it shows in the form-level `role="alert"`. As asked: the request names it and its place. The element is the technology's own.
- [x] form messages — success `<p role="status" class=success>`; form-level error `<p role="alert">` only when there are no `fieldErrors` — contact's own way.
- [x] submit — `<button type="submit" className="btn-primary">`, disabled while pending and showing the pending label. Settled by the shared class (`global.css`, used by registration-button) over contact's hand-written `.submit` (level 4, the shared piece against the reference's copy). Visible difference: primary colour instead of ink. Sign-out uses `.btn-outline`, which is on the scale and new here (0 users); `.btn-secondary` does not exist.
- [x] links between auth pages (forgot password, create account, back to sign-in) — `<Link className="text-link">` — the shared class, 7 files.
- [x] header account link — a new position. Desktop: in `.actions`, after RegistrationButton. Mobile: in `panelExtra`, after `registerPanel`. The header has a single instance, so there is no order to read; the existing controls keep their place and the new one follows in reading order. New classes `accountBar`/`accountPanel` mirror `searchBar`/`searchPanel`: 44px min, `--color-surface` text, focus outline `--color-live`, the bar hidden below 768px exactly like `searchBar` (neighbouring position). Text label only, no icon.
- [x] values — colour and radius only through tokens (`--color-*`, `--radius-button`). The theme has no spacing scale (only section/gutter tokens), so write no new spacing literals: composed classes carry contact's spacing, and the form width composes `.contactForm` rather than retyping 680px.
- [x] not copied from contact: its copy, the 680px literal, the honeypot's inline `style` object (use one honeypot piece), and its hand-written `.submit` (the project has `.btn-primary`).

## Implementation Steps
1. ~~Run `ui-consistency:finding-patterns`~~ done by the lead: build against the UI checklist above. (Original step: Run `ui-consistency:finding-patterns` on `apps/client` (contact form, header) and follow its checklist. If that skill is not installed, do the same review manually with `ui-styling`/`frontend-design`: list classes, tokens, spacing, focus styles, error/success patterns used by `ContactForm` and header actions; record the checklist at the top of the PR description.
2. Shared pieces: `use-auth-action.ts`, `auth-field.tsx`, `honeypot-field.tsx`, `use-fragment-token.ts`, `auth-form.module.css`.
3. Forms: sign-in, sign-up, resend, forgot (pure forms).
4. Token forms: verify (single submit button "Xác nhận email"; no auto-submit so mail scanners cannot sign anyone in), reset (new password).
5. `AccountPanel`: email read-only, member-since date (`Intl.DateTimeFormat(locale)`), name form, separate sign-out form (`.btn-outline`, per checklist).
6. Header: link + icon-free text label in both places; classes mirroring `searchBar`/`registerPanel`; `aria-current` not needed.
7. Layout: read cookie presence, pass `signedIn`.
8. `pnpm --filter @kamito/client typecheck && lint && test`.

## Todo List
- [x] finding-patterns checklist captured
- [x] shared hooks/fields/CSS
- [x] 7 components
- [x] header + layout
- [x] typecheck/lint/unit green

## Success Criteria
- [x] Client typecheck (18/18 repo), lint (9/9), unit (227/227) pass.
- [x] UI checklist satisfied (see checklist above; same field/control/error classes as contact; `.btn-primary` submit).
- [x] Visual + a11y via P08: `accessibility.spec.ts` mobile and prod-mode desktop pass (4/4 in `next start`); dev-mode desktop failures open (see plan.md).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| `composes` across modules unsupported by build | L×L | Fallback: copy 4 small rules into `auth-form.module.css` |
| Header crowded on mobile | M×L | Link lives in `panelExtra` on mobile, `.actions` only at desktop breakpoints (follow `registerBar`/`registerPanel`) |
| Hydration mismatch from reading hash | M×L | Read in `useEffect`, initial render without token |

## Security Considerations
- Token kept only in component state + hidden input; removed from address bar immediately.
- Password inputs never echoed back in action state.
- No `dangerouslySetInnerHTML`.

## Next Steps
Feeds 08. Rollback: revert commit (header link disappears; nothing else references components).
