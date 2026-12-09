# Phase 40e — Invisible-character guard, load coverage, standalone start and docs (Group AG)

**Status: merged into main `e7870f5`; V3/V4 gate GREEN; k6 rerun, actual staging image/ops acceptance remain separate** (k6 run and Docker image not done on this host) · **Schema migration: none** · **Effort ~1.5 d** · **Depends on:** code part (steps 1–4) on main 6e69bd3; docs part (step 5) after 40a–40d are merged. File-disjoint from 40a–40d.

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-40e-invisible-character-guard-load-coverage-and-docs.md`
Worktree `F:/wtt-wt/p40e`, branch `w8/p40e` from main.

## Context links
- Parent: [phase-40](phase-40-runtime-client-and-release-hygiene.md) req 4, 10, 11, 12, plus the docs for 40a–40d.
- Perf baseline: [p16 k6 baseline](reports/tester-261201-p16-k6-baseline.md), [p16 k6 after](reports/tester-261201-p16-k6-after.md).
- Runbooks: [deployment-guide](../../docs/deployment-guide.md) (Lighthouse, Playwright, Docker), [phase-15 gate](phase-15-w1-w2-regression-gate.md) open concern (2).

## Current behaviour (verified)
- **Req 4:** `apps/client/next.config.ts:5` sets `output: 'standalone'`; the image runs `node apps/client/server.js` (`docker/client.Dockerfile:16-20`). `pnpm start` = `next start --port 3001` (`apps/client/package.json:9`) and Playwright's `E2E_NEXT_MODE=start` (`playwright.config.ts:51`) use `next start`, which prints the standalone warning. CI builds the 5 Docker targets but smoke-tests only admin.
- **Req 10:** `git grep` for U+200B–200F, 202A–202E, 2060–2064, 2066–2069, FEFF, 00AD finds one source hit: a U+FEFF at the start of `apps/admin/src/resources/content/content-labels.ts:1`, plus two plan reports (`plans/…/code-reviewer-261203-p32a-team-standings.md`, `plans/reports/code-reviewer-261117-phase-10-public-rankings-players.md`). No guard in CI (`.github/workflows/ci.yml:144-151`).
- **Req 11:** k6 reader covers overview, live matches, info session, bracket, match detail (`scripts/load/matchday-churn.k6.js:15,47-55`); no board or player profile. The load seed makes fixture players public (`apps/api/test/playwright/matchday-load.seed.ts:66`) but does not write their slugs into `world.json` (`:119`). No public-account login exists in the harness. `lighthouse-audit.mjs` takes plain URLs (`apps/client/tests/performance/lighthouse-audit.mjs:7-20`), no cookie or auth input.
- **Req 12:** migration inventory in `docs/architecture-data-and-media.md:11-42` lists all 32 migrations (current). Stale: `deployment-guide.md` items 11 and 15 still say "18 migration" (`:787`, `:3`) and `development-roadmap.md:45,102`. Broken report link (4 docs) → `../plans/261125-0951-figma-ui-redesign-admin-client/reports/tester-261125-client-figma-regression.md` in `deployment-guide.md`, `development-roadmap.md`, `project-changelog.md`, `public-site.md`. Event-hub tab labels are `event-hub-page.tsx:31-39` (Thông tin, Nội dung thi đấu, Danh sách đăng ký, Đăng ký trực tuyến, Bốc thăm, Lịch thi đấu, Bàn, Kết quả, Tài trợ).

## Requirements (→ phase-40 numbers)
1. **(req 10)** `scripts/check-invisible-characters.mjs`: lists tracked files with `git ls-files -z`, skips binary extensions (png, jpg, jpeg, webp, gif, ico, pdf, xlsx, zip, woff, woff2, ttf) and `plans/**` (planning notes, not source), reads as UTF-8, reports `path:line:col U+XXXX` for each hit of the set above, exits 1 on any hit not in `ALLOWLIST` (an explicit array of `{ path, codePoint, reason }` in the script; starts empty). U+00A0 is not in the set (visible spacing used in Vietnamese copy).
2. **(req 10)** Remove the BOM from `content-labels.ts` (no other byte change). Root script `"check:invisible": "node scripts/check-invisible-characters.mjs"`; CI step `- run: pnpm check:invisible` after `pnpm install` in the main job.
3. **(req 11)** Seed writes `playerSlugs` (public fixture players) into `world.json`; k6 `PAGES` gains `board` (`/vi/events/{slug}/board`) and `player_profile` (`/vi/players/{slug}`); `ENDPOINTS` and thresholds follow the existing pattern. Account pages are not added: no public-session login in the harness (recorded as a boundary).
4. **(req 11)** Lighthouse: document passing a seeded public player URL; authenticated `/account` is a recorded boundary (the runner has no auth input; adding one is out of scope).
5. **(req 4)** Keep `next start` for local and Playwright; document that the warning is expected there and that production runs `server.js`. Validate the real command: build the client Docker target and `curl` `/vi` → 200 from the container (or, without Docker, run `.next/standalone/apps/client/server.js` with `.next/static` and `public` copied as the Dockerfile does). Record which one ran.
6. **(req 12)** Fix the stale counts (say "32 migration" or point to the inventory instead of a number), repair the 4 broken links (point to the existing report or remove the link with a note), align any event-hub tab names in docs with `event-hub-page.tsx:31-39`. Create an event-hub admin doc **only if** at least two docs repeat the same operational steps; default: no new doc.
7. **Docs for 40a–40d** (after they merge): `code-standards.md` "Theo dõi lỗi và job" (throttle keys, client abort), "Worker và queue" (dashboard bound, reconnect log throttle), "Danh sách: một đường duy nhất" (40b services), "Xếp hạng và hồ sơ công khai" (privacy module, entry-id results); `public-site.md` or `cache-revalidation.md` (sitemap cache); `deployment-guide.md` (standalone start, `check:invisible`, error-tracking spec note); `project-changelog.md` and `development-roadmap.md` entries.

## Decisions taken
- No switch: CI/tooling, tests and docs; the BOM removal does not change rendered output.
- `plans/` is excluded from the guard rather than allowlisted file by file: it is not shipped source. The two BOMs there are left as is.
- **Does not edit `docs/architecture-data-and-media.md`**: the inventory there is current, and the VTTF V2 gate adds "Migration V2" to it.

## Related code files
- **Create:** `scripts/check-invisible-characters.mjs` · `scripts/check-invisible-characters.test.mjs`.
- **Modify:** `apps/admin/src/resources/content/content-labels.ts` (BOM only) · `package.json` (one script) · `.github/workflows/ci.yml` (one step) · `scripts/load/{matchday-churn.k6.js,run-matchday-load.mjs,run-matchday-load.test.mjs}` · `apps/api/test/playwright/matchday-load.seed.ts` · `docs/{code-standards.md,deployment-guide.md,development-roadmap.md,project-changelog.md,public-site.md,cache-revalidation.md}`.
- **Must not touch:** `docs/architecture-data-and-media.md` (V2 gate), `apps/client/**` source, `apps/api/src/**`, every file in 40a–40d.
- **V2 overlap:** none in code. Docs: V2 phases may append to `project-changelog.md`/`development-roadmap.md`; append-only edits, rebase if needed.

## Implementation steps
1. Guard script + test (fixture strings built with `String.fromCodePoint`, so the test file itself stays clean); run on the repo → exactly one hit; remove the BOM → zero.
2. Root script and CI step.
3. Seed `playerSlugs`, k6 pages; dry-run the k6 script parse (`k6 inspect` via the runner's Docker path if available); run the load test once if Docker is up, else record the gap.
4. Standalone validation (Docker or manual server.js).
5. After 40a–40d merge: docs edits; run the link check (node one-liner over `docs/*.md`, as used in planning) → zero broken.
6. tester and code-reviewer.

## Tests
- `node --test scripts/check-invisible-characters.test.mjs`: each code point class detected with path:line:col; allowlist entry suppresses exactly its path + code point; binary and `plans/` skipped; clean input exits 0.
- `node --test scripts/load/run-matchday-load.test.mjs` (world with `playerSlugs`).
- `pnpm check:invisible` → 0 hits; `pnpm --filter @kamito/admin test` (labels file still compiles).
- Perf (if run): record machine, Docker, VUs, duration, DB size; compare with the p16 baseline per endpoint; no throughput claim from fixture runs.

## Checks
```bash
cd /f/wtt
node --test scripts/check-invisible-characters.test.mjs scripts/load/run-matchday-load.test.mjs
pnpm check:invisible
pnpm turbo run lint typecheck --filter @kamito/admin --filter @kamito/api
node -e 'const fs=require("fs"),p=require("path");let bad=0;for(const f of fs.readdirSync("docs").filter(n=>n.endsWith(".md")).map(n=>"docs/"+n)){const t=fs.readFileSync(f,"utf8");for(const m of t.matchAll(/\]\(([^)#\s]+)(#[^)\s]*)?\)/g)){if(/^(https?:|mailto:)/.test(m[1]))continue;if(!fs.existsSync(p.resolve(p.dirname(f),decodeURI(m[1])))){bad++;console.log(f,"->",m[1]);}}}process.exit(bad?1:0)'
# note: code-standards.md "ctx" is a code sample, not a link; exclude it if it still matches
```

## Success criteria
- Guard green on the repo, red on a planted fixture; CI runs it.
- k6 covers board and player profile; account and authenticated Lighthouse recorded as harness boundaries.
- Production start command validated (method recorded); `next start` warning documented.
- Zero broken relative links in `docs/`; no stale migration count; docs describe 40a–40d.

## Risks
| Risk | L×I | Mitigation |
|---|---|---|
| Guard flags a legitimate fixture later | L×L | explicit allowlist entry with reason; reviewed in PR |
| Docker not available on the Windows host | M×L | manual `server.js` run with static assets; record the method |
| k6 run not possible locally | M×L | script and seed covered by unit tests; gap recorded, no numbers invented |
| Docs conflict with V2 appends | L×L | append-only, rebase |

## Security
- Guard closes the bidi/invisible-character class in source (Trojan Source). No secrets in scripts; k6 world file stays mode 0600.

## Result and gaps (2026-12-07, w8/p40e)
- Done: guard (CI step, tests, wider code-point set after review), BOM removed, k6 board and player_profile pages (opt-in `READER_PAGES=all`, default keeps the p16 five-page mix), canonical `p-<uuid>` profile slugs in the seed, docs for 40a-40d, stale counts, links, tab names and merge markers.
- Standalone start checked by hand: `server.js` on ports 3497 (client) and 3498 (API), `/vi` and `/vi/events` 200. Method: manual, no Docker on the host.
- Gaps: k6 run not done (no Docker or k6, so no numbers and no p16 comparison); Docker image not built; account pages and board auto-refresh not in the load script (recorded boundaries); `prismaListQuery` RepeatableRead left as a follow-up (api source out of ownership).

## Rollback
Revert the branch commit (CI step and script go together).

## Next steps
- Phase 40 exit: full gate (lint, typecheck, build, all tests, admin browser, client Playwright prod, full-flow) on main with 40a–40e; then VTTF V4 may start.

## Carried from 40b review (2026-12-05)
- `prismaListQuery` (and its code-standards row) still runs page and count in an array `$transaction` at READ COMMITTED, so they can read different snapshots. Pass `isolationLevel: RepeatableRead` as 40b did, assert it in its unit test, and update the code-standards row. If that file is out of 40e's ownership, record it as a follow-up instead.
- Lists moved into batch transactions now carry Prisma's 5 s transaction timeout (previously bounded only by the 15 s statement timeout). Document it in the docs step; change it only with evidence.

## Carried from the 40a/40b/40d gate (2026-12-05)
- Bull-board teardown log noise: `bull-board-redis-dropped` and `bull-board-redis-down` e2e specs log `Stream isn't writeable and enableOfflineQueue options is false` on QueueModule close. Tests pass. Silence the teardown path or document the line. (40a)
- Browser-DSN error-tracking path not exercised: the gate env has no `ERROR_TRACKING_BROWSER_DSN`, so the browser test skipped. Run once with a DSN, or record the gap before the phase-40 gate closes. (40d req 5)
- Per-page dictionary bundle claim unverified: the gate compared against the p38 build, not a clean pre-40 baseline. Measure per page on a clean baseline (gzip too), or drop the per-page claim. Two chunks still carry both dictionaries via `format` from `get-dictionary.ts` in the account and auth forms (`registration-form`, `account-panel`, `reset-password-form`, `sign-up-form`). (40d)
- AppSetting DB check owed: no `psql` on the gate host, so the read-only SELECT on the gate DB for leftover keys is not done. The code check found no new keys from phase-40 specs; existing writers restore state. (gate, layer 6)
- Sitemap TTL note for the docs: `suppressed` counts can carry over from an earlier burst (40a L6). Say so in `code-standards.md`.

## Carried inbound from 40c (2026-12-06)
- Privacy matrix (`public-profile-privacy-matrix.e2e-spec.ts`): add L3 photo assertions (photo only for the public, active, unmerged player).
- Claim view and team roster are covered at function level only; add HTTP coverage in the matrix or record the gap.
- EXPLAIN evidence for player results is fixture-sized (Match 23, Entry 24). Re-run on a larger fixture before any performance wording in docs, or state "fixture only".
- Bull-board teardown noise, browser-DSN path, bundle claim, AppSetting leftover check: same items as above; tracked once, here.
