# P09a admin English locale - implementation report (2026-12-09)

Branch v9/09a (from main 1fb0ede). Status: DONE_WITH_CONCERNS (browser specs not run, by instruction).

Commits: 90fe186 setting + /auth/me; acbc233 admin store/shell/shared; 7e8ab30 pages (login, settings frame, overview, tournaments list); 18e978b tests + docs; plus fix commit for client typecheck.

Tests: shared 429/429; admin unit 379/379 (10 new in admin-locale.test.mjs); api auth e2e 12/12 (+1 new case) and registration-payment-foundation 17/17 on kamito_tt_w1p36a_test; typecheck all packages, lint all, admin vite build clean.

Deviations: applyAdminEnglishFlag is called in loadCurrentUser (providers/current-user.ts), not AuthGate, so every /auth/me load applies it; http-client keeps its own vi/en failure texts keyed on html[lang] because the public client also typechecks that file without allowImportingTsExtensions. event-labels.ts untouched (copy lives in event-list-copy.ts).

Not translated (as planned): other screens, setting labels/descriptions, API errors, round titles and audit action labels inside the overview.

Browser specs for lead: admin-locale-switch.browser.mjs (new), failed-jobs-card, request-foundation*, shared-ui-parts, registration-payment-settings, umpire-phone-fit, draw-reveal*; full test:admin-browser before main.
