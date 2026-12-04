# P01c public accounts master switch — report
Branch v1/p01c, commit b2e2b48 (on af69306). Status: DONE_WITH_CONCERNS (Playwright spec written, not run).
- Setting `publicAccounts.enabled` (default true) + `/site.publicAccountsEnabled` + 2 error codes.
- API: `PublicAccountsOpenGuard` (before session/body), on PublicAuthController (sign-out exempt via metadata) and `PublicAccountRoute()`. Sessions kept dormant; receipt upload not exempt.
- Client: `arePublicAccountsOpen`, header links hidden, CTA hidden, 7 pages -> closed notice (+ sign-out when cookie), runner maps 403 code. vi+en copy.
- Docs: public-site.md section (incl. ops rule: close only when no registration awaits payment), auth-and-rbac.md row.
- Checklist: plans/261204-1108-vttf-boss-feedback-priorities/ui-consistency-checklist-p01c.md
- Tests: shared 339 pass; client unit 384 pass; API new switch spec 5 pass (2 fail with guard neutralised); public-site, public-auth-flow/isolation, account claims/matches/registrations/receipts/isolation pass; typecheck, lint, package build clean.
- Not run: client Playwright public-accounts-switch.spec.ts (lead after gate).
