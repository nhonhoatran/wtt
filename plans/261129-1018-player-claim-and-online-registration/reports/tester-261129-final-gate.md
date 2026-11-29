# Final gate evidence (P15) - 2026-11-29

Env: `cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a` (WSL2 Docker PG 5433, Redis 6380, Mailpit 8025). Steps run sequentially, nothing else running.

| # | Step | Result |
|---|---|---|
| 1 | `pnpm typecheck --force` | exit 0, 14/14 tasks, 0 cached |
| 2 | `pnpm lint` | exit 0, 9/9 tasks |
| 3 | `pnpm test` (root, turbo + scripts) | exit 0. ui-tokens 10; shared 29 files/151; ranking-engine 36; competition-engine 230; client 50 files/286; admin node:test 126/126; worker 15 files/93; api 148 files/902; root scripts/*.test.mjs 19 (18 pass, 0 fail, 1 skipped) |
| 4 | API suite alone `cd apps/api && pnpm exec vitest run` | exit 0, 148 files / 902 tests passed |
| 5 | `pnpm test:admin-browser` | 47/47 pass, 0 fail, 0 skip (see note A) |
| 6 | `pnpm --filter @kamito/client build` | exit 0; `/[locale]/account` and `/[locale]/account/register/[eventSlug]` dynamic (server actions async, build proves it) |
| 7 | `pnpm --filter @kamito/admin build` | exit 0 (chunk-size warning pre-existing) |
| 8 | `E2E_NEXT_MODE=start pnpm exec playwright test` (client, full) | exit 0: **148 passed, 22 skipped, 0 failed** (170 total, 2 projects). Skips are pre-existing (CSP spec, site-chrome mobile-only, rate-limit/home/schedule mobile). New `online-registration.spec.ts` 14/14 (7 x desktop+mobile); `accessibility.spec.ts` incl. new signed-in test 4/4 + existing 4/4; `public-account.spec.ts` 10/10 |
| 9 | `git diff --stat -- apps/api/src/modules/auth packages/db/prisma/schema/auth.prisma` | empty |

Note A (gate hygiene): `test.env` sets `NODE_ENV=production`. With it exported, `ranking-date-context.browser.mjs` fails 8/8 deterministically (form keeps old day 27/11, ranking files untouched, same result with a faked browser clock and with a 1.5 s pause, so not time or animation related). With `NODE_ENV` unset (what the debugger report used) the full admin suite is 47/47. The run in row 5 was `( . test.env; unset NODE_ENV; pnpm test:admin-browser )`. The earlier runs with NODE_ENV=production (39/47) are an env artefact, not a code defect. Other steps (API, client, Playwright) pass under NODE_ENV=production. Recommend documenting `unset NODE_ENV` for the admin-browser step.

Note B: staff sign-in is limited to 5 per 60 s per IP (`auth.login.ipMaxAttempts`). Each Playwright worker that uses the registration world signs one temporary admin in; when a spec failed repeatedly mid-development this produced 429s in `withContentAdmin`. I cleared the `*login-ip*` Redis key of the throwaway test Redis between debug runs. The final full run needed no clearing (only the key purge before it).

## Journey coverage (online-registration.spec.ts, real API + worker + Mailpit)
CTA to register page to sign-in with `next` to register page; foreign `next` ignored; alias found by alias only, legal name and private player never found; claim PENDING, approve, vi mail (link `/vi/account`, BTC note HTML-escaped), APPROVED; MS submit, PENDING, cancel (+ no horizontal overflow at 390 px); newcomer request (own values with DD/MM/YYYY), BTC create-player with edited club, mail has no birth date (either format) and no name, APPROVED, register MS, not listed on `/vi/players`; MD with flagged player (needsReview copy), override approval, mail, pair on public event players page; register page noindex (header + meta); published MS draw removes MS option while MD stays and CTA stays.

## Deviations / notes
- World uses the admin API for event (timezone-wall-clock window computed with Intl), sub-events, players, claim/registration decisions, create-player. DB shortcuts: verified visitors (hashed credential, signed in through the real form), published-draw row (same row the lock reads), and an approved claim in the accessibility test only.
- Copy: `account.players.searchHint` 2 to 3 characters fixed in vi/en JSON. `account.register.pickPartner` / `partnerChosen` keys are NOT added: the P11 component uses `partnerLabel` for both the pick button and the status line, so UI works; wiring new keys needs P11 files (out of ownership).
- No interactive manual smoke (no GUI session); the same steps are asserted by the Playwright journeys and admin browser fixtures.
