# UI-consistency checklist — P01c public accounts master switch (`publicAccounts.enabled`)

Written 2026-12-04 against branch `v1/p01c` (from `af69306`), after reading the existing auth pages, header and event CTA. Client only (`apps/client`, tokens.css + global.css, CSS modules). The setting row in admin `/settings` is generic (boolean editor, group "publicAccounts") and adds no new admin UI. If this file and the code disagree, the code wins.

## References chosen (nobody named one)
- Closed notice → the layout of `verify-email` and `forgot-password`: `<main id="content" className="container">`, `<h1 className="page-title">`, then one `<p>` of plain text (no card, no alert box, no new CSS).
- Sign-out button → the second form in `components/auth/account-panel.tsx`: `<form className={styles.form}>`, hidden `locale` input, `button.btn-outline` + `styles.button`, pending label `copy.common.sending`, error as `<p role="alert" className={styles.error}>`.
- Hidden links → the `RegistrationButton` precedent: an optional header element is simply not rendered when its setting is empty (no placeholder, no gap).

## Files and elements (`/vi`, `/en`; desktop and mobile)
- [ ] `components/auth/public-accounts-closed-notice.tsx` (new, 28 lines): one `h1.page-title` (`auth.closed.title`), one `<p>` (`auth.closed.body`), optional sign-out form. No custom class, no icon.
- [ ] `components/auth/public-accounts-closed-gate.tsx` (new): server helper used as the first statement after the locale check in 7 pages: `sign-up`, `sign-in`, `verify-email`, `forgot-password`, `reset-password`, `account`, `account/register/[eventSlug]`. It runs before `getPublicSession`, so no API call and no redirect to `/sign-in` or `/account`.
- [ ] `components/layout/site-header.tsx`: `accountsOpen` (default true) hides both header links (`accountBar` in the bar, `accountPanel` in the mobile menu panel). The search link, language switcher and register button keep their order; no empty `gap` left over.
- [ ] `components/events/event-registration-cta.tsx`: `accountsOpen=false` returns `null`: no wrapper div, no "Đã đóng đăng ký" note (that note means "event registration closed", a different state). The overview page keeps its spacing without the CTA.
- [ ] `lib/public-auth/auth-action-runner.ts`: a 403 `PUBLIC_ACCOUNTS_CLOSED` from a form action shows `auth.common.accountsClosed` through the usual `role="alert"` `AuthFormMessages` line, same as the rate-limited message. Account-form actions (claims, registration) use `account.errors.PUBLIC_ACCOUNTS_CLOSED` through `accountErrorMessage`.

## Copy (written like neighbouring strings: sentence case, full stop, no exclamation, "Ban tổ chức" as in the registration copy)
| Key | vi | en |
|---|---|---|
| `auth.closed.title` | Tài khoản người xem đang tạm đóng | Visitor accounts are temporarily closed |
| `auth.closed.body` | Ban tổ chức đang tạm đóng đăng ký, đăng nhập và đăng ký thi đấu trực tuyến. Kết quả và lịch thi đấu vẫn xem bình thường. | The organisers have paused sign-up, sign-in and online registration for now. Results and schedules are still available as usual. |
| `auth.common.accountsClosed` / `account.errors.PUBLIC_ACCOUNTS_CLOSED` | Tài khoản người xem đang tạm đóng. Vui lòng thử lại sau. | Visitor accounts are temporarily closed. Please try again later. |
Sign-out button reuses `auth.account.signOut` ("Đăng xuất" / "Sign out"). The page `<title>` stays each page's own meta title (e.g. "Đăng nhập"); only the `h1` and body change.

## Verify (closed state, then open state again)
- [ ] Closed, signed out: header shows no "Đăng nhập" (desktop bar and mobile menu); nothing else in the header shifts or leaves a blank gap; footer unchanged (no account link lives there).
- [ ] Closed, each of the 7 pages: HTTP 200, `X-Robots-Tag: noindex, nofollow` still present, exactly one `h1`, text as in the table, no form fields, no sign-out button without a session cookie.
- [ ] Closed, signed in (cookie present): header shows neither "Tài khoản" nor "Đăng nhập"; `/vi/account` shows the notice plus an outline "Đăng xuất" button, left-aligned like the account page's; click signs out and lands on `/vi`; the notice then has no button.
- [ ] Event overview with open registration: no CTA, no empty block between the sub-event cards and the news section. Event with registration not yet open or closed: also nothing (all three CTA states hide).
- [ ] Mobile 375 px: no horizontal scroll; notice text wraps; the sign-out button is at least 44 px tall (`btn-outline` min-height).
- [ ] Keyboard: skip link still lands on `#content` (the notice keeps `<main id="content">`); the sign-out button is reachable and has the standard focus ring.
- [ ] axe: closed page has no new violations (single `h1`, landmark `main`).
- [ ] Open (default) state is pixel-identical to before: header links, CTA, 7 pages.
- [ ] A form submitted just after the switch is turned off (page loaded earlier) shows the closed message in the form's alert line, not "Có lỗi xảy ra".

## Known edges (accepted, not UI bugs)
- Verify and reset links already mailed open the closed notice (the token is not consumed).
- A cached `/site` can show the old state for the settings tag revalidation window; the API guard still refuses, and the form shows the closed message.
- Stale `/site` (cache or outage) while the API says closed: `getPublicSession` returns null for the 403 `PUBLIC_ACCOUNTS_CLOSED` answer; `/account` and `/account/register/[eventSlug]` turn the loaders' `PublicAccountsClosedError` into the same closed notice (no error boundary, no redirect loop). Other pages show their form; submitting shows `auth.common.accountsClosed`.
