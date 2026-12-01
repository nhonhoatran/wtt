# Tester report: W3 regression gate (P16–P22)

Saved by the lead from the tester's hand-back (the tester agent may not write report files).
Code under test: a7bda26 (HEAD moved to 81f3a04 mid-run, docs only). Run dir: `test-results/gate-w3-ee7cf3d1-5194-60cb-ebb1-ac3cee546671/`. DB `localhost:5433/kamito_tt_w1p23_test`, env `test-results/261130-w1-p23/test.env`. No source edits, no commits, `.env` absent before/after.

## Verdict: RED (first run)
- Admin browser: 2 deterministic failures (same test, 2 viewports).
- Admin full-flow desktop/mobile: NOT RUN (runner hardcodes `kamito_tt_phase12_test`; that DB is one migration behind).
- Lighthouse: match + ONGOING event pass; board and player profile fail SEO only because of intentional `noindex`.

## Results
| Step | Result |
|---|---|
| lint + typecheck `--force` | 18/18 |
| build `--force` | 9/9 (admin chunk-size warning, as W1–W2) |
| Unit | shared 173, competition-engine 243, ranking-engine 36, ui-tokens 10, worker 109, client 339, admin 195; scripts 43 pass + 1 declared skip |
| API e2e | 174 files, 1064/1064; 26 migrations incl. `20261201100000_add_event_check_ins` |
| Admin browser (17 files) | 163/165, **2 fail**: `player-in-event-console.browser.mjs:119` (390 px + 1440 px) |
| Client Playwright prod | 181 pass / 27 declared skip / 0 fail / 0 flaky |
| Admin full-flow | **blocked** (target) |
| Lighthouse mobile | see below |
| k6 `--label=w3-after`, 200 VUs | rc 0; 0 5xx, 0 429, 0 DB_BUSY_RETRY, 0 churn 409; upstream calls/render 0.129 (P16 0.135) |
| compose config | rc 0 (syntax only) |
| root `pnpm test` | 13/13 |

## Failed test
`player-in-event-console.browser.mjs:119` "Rút khỏi nhánh opens the draw dialog on the withdraw choice": `getByRole('dialog', { name: /Thao tác với Nguyễn Văn An/ }).getByRole('button', { name: 'Rút khỏi nhánh' })` not found. Aria snapshot exposes the nested modal as `dialog "VĐV trong giải"` (outer drawer title); its "Rút khỏi nhánh" button is disabled (reason empty). Reproduced in an isolated rerun (11/13 twice). P21 verify passed 11/11 on 193f037, before `initialOperation`/`lockOperation` landed.

## Lighthouse (perf / a11y / SEO; thresholds 85/90/95)
| URL | Score | Result |
|---|---|---|
| match `/vi/events/entries-449ac3/matches/8` | 95/100/100 | pass |
| ONGOING event `/vi/events/entries-602aa5` | 99/100/100 | pass |
| board `/vi/events/entries-602aa5/board` | 98/100/54 | SEO fail: intentional `noindex, nofollow` (`board/page.tsx:19`) |
| player profiles (2 fixtures) | 99/100/66, 99/100/58 | SEO fail: fixtures are `noindex` (`ranking-browser-fixture.ts:52`) |
| `/account` | — | not run (runner has no auth) |

## k6 W3 vs P16 after (p50/p95/p99 ms)
site_overview 1861/3113/3624 (P16 1847/3067/3552) · site_matches_live 2147/3455/4216 · site_info_session 2396/3976/4731 · site_bracket 2345/3901/4523 · site_match_detail 1986/3429/3985 · api_schedule 49/84/117 (P16 56/89/124) · api_matches 36/67/95 · api_bracket 28/56/82 · churn_save 73/169/408 · churn_confirm 83/190/223. Gap: no board/auto-refresh/profile/account traffic in the script.

## Flaky
`rankings-and-players.spec.ts:179` passed both viewports. Race by reading: `ranking-publish.seed.ts:83–91` reads `queue.getCompletedCount()` right after the SSR shows the new ranking; BullMQ marks completed only after the processor returns. Fix: wait for job completion.

## Notes
- Skips all declared (viewport/env guards; `rate-limit.spec.ts:15`, `matchday-refresh-and-board.spec.ts:123` skip on config).
- Localhost test-DB password printed once in the tester transcript (same as W1–W2 concern).
- `next start` + `output: standalone` warning persists (W8).

## Re-run after fixes (2026-12-01): GREEN
Fixes are test-only; no app change was needed:
- 1bb37f4: the full-flow helper opens the phone "Bộ lọc" sheet (P22 moved the filters there).
- c3fc659: the withdraw dialog is located by text. Root cause: under `NODE_ENV=test`, rc-util `useId` returns the constant `test-id`, so every antd dialog's `aria-labelledby` points at the outer drawer title. Production ids are unique. The test now also asserts that the button is disabled until a reason is typed.
- 32421d5: score-drawer restore waits for the stored draft before reloading. This was a race at 390 px under `NODE_ENV=test`.
- 370bd38: the ranking seed polls `getCompletedCount()` until the job is complete. Before the fix 2 of 5 repeats failed; after it, 5/5 pass (`--repeat-each=5`, desktop).

Results:
- Admin full-flow on `kamito_tt_phase12_test` (migrated to head, 26/26):
  - desktop 1/1 pass, cleanup left 0;
  - mobile attempt 1 failed at step 4 (the phone filter sheet); attempt 2, after 1bb37f4, 1/1 pass, cleanup left 0.
- Admin browser full suite on a quiet machine, `NODE_ENV=test pnpm test:admin-browser`: **165/165**, rc 0, 524 s. Log: `test-results/gate-w3-admin-browser-rerun/run.log`.
- The `results-refresh` "not ongoing is not polled" timeout seen once during a concurrent run did not recur.
- Lighthouse SEO on the `noindex` pages (board, fixture players) is accepted as by design. It is not a gate failure.

## Unresolved questions
1. Lighthouse SEO policy for `noindex` pages (board, fixture players); `/account` auth path in the runner.
2. k6 coverage for board/auto-refresh/profile traffic.
