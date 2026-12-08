# Code review: phase 40e (invisible-character guard, k6 coverage, standalone start, docs)

Branch `w8/p40e`, range `f8b13d7..990c82c` (eddfd4f, 94e112e, 990c82c). 22 files, +183/-25. Findings only, no code or docs edited.

**Score: 7.5/10.** The scope is small and tidy: the BOM fix changes only those 3 bytes, the exit codes are clean, no doc goes over 800 lines and no file links are broken. Two things reduce the score. The guard's character set misses a proven way to hide code, and the new k6 player-profile metric times a redirect path instead of the real page. A few stale markers and small wording errors are left in the docs.

## Scope
- Code: `scripts/check-invisible-characters.mjs` (+test), `package.json`, `.github/workflows/ci.yml`, `apps/admin/src/resources/content/content-labels.ts`, `scripts/load/matchday-churn.k6.js` (+test), `apps/api/test/playwright/matchday-load.seed.ts`.
- Docs: auth-and-rbac, code-standards, deployment-e2e-testing, deployment-guide, development-roadmap, journals/261125-client-final-gates, project-changelog, public-site*, scheduling, system-architecture.

## Checks run
| Check | Result |
|---|---|
| `pnpm check:invisible` | exit 0, 0 hits (~2.6 s for ~2,400 tracked files) |
| Planted U+200B in a tracked file (intent-to-add), run directly / through an NTFS junction / with a lowercase drive path | exit 1 each time, `zz-probe.ts:1:2 U+200B`. The main-guard trap seen in P01b did not reproduce. The probe file and junction were removed |
| `node --test scripts/check-invisible-characters.test.mjs scripts/load/run-matchday-load.test.mjs` | 12/12 pass |
| Wider code-point scan of the tracked files (U+061C, 180E, 2028/2029, 034F, Hangul fillers, FFF9–FFFB, FE00–FE0F, E0000–E007F, E0100–E01EF, 00A0) | 0 hits outside `plans/`. The only hits are the 2 known BOMs under `plans/`. 0 files with CRLF. **0 U+00A0** |
| U+2028 probe: `// note<U+2028>console.log(...)` run with node | the hidden statement runs; `findHits` returns 0 |
| BOM byte check: old file without its first 3 bytes compared with the new file | identical (only `EF BB BF` removed) |
| Docs link check over `docs/**/*.md` (files + heading anchors) | main: 6 broken; branch: 1 (`ctx`, a code sample) |
| `wc -l docs/*.md` | max 699 (code-standards). `architecture-data-and-media.md` not touched |
| `pnpm turbo run lint typecheck test --filter '...[main]'` (test.env, `kamito_tt_w1p36c_test`) | exit 0, 11/11 tasks (9 cached); admin test 295/295; API 267 files passed / 1 skipped, 1624 tests passed / 2 skipped (37 min, shared host) |

## Critical
None.

## High

**H1. The guard misses U+2028/U+2029, which end a comment without being seen (proven bypass of the Trojan Source class).** `scripts/check-invisible-characters.mjs:11`.
JS and TS parse U+2028 and U+2029 as line terminators. Many editors and diff views show them as nothing or as one line. So `// note<U+2028>doEvil()` looks like a single comment but runs `doEvil()`. Probe: node ran the hidden statement, and `findHits` reported 0. The phase's Security section says the guard "closes the bidi/invisible-character class". It does not yet. The same set also leaves out:
- U+061C ARABIC LETTER MARK, which is in the Trojan Source bidi list next to LRM and RLM.
- Tag characters U+E0000–E007F, used for invisible ASCII "smuggling".
- Variation selectors supplement U+E0100–E01EF, used to hide payloads in 2025 supply-chain attacks.

None of these appears in tracked source today, so adding them costs no false positives.
Fix: `const INVISIBLE = /[­؜᠎​-‏  ‪-‮⁠-⁤⁦-⁩﻿]|[\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;`. Add these to the `classes` array in the test, including one astral code point to check the column. Update the list in `docs/deployment-guide.md` (check:invisible paragraph). Leave U+FE0F (emoji presentation) and U+200D out of any widening; U+200D is already flagged, see L5.

## Medium

**M1. The k6 `site_player_profile` metric uses `Player.slug`, which the client redirects.** `apps/api/test/playwright/matchday-load.seed.ts:78`.
Public profile URLs are `p-<uuid>` (`publicPlayerSlug`). `apps/client/src/proxy.ts:74-80` looks the profile up and answers **301** for a DB slug (`public-player-profile.query.ts:57`). k6 follows the redirect, and the `Response.timings` that `record()` stores cover only the final hop. The result:
- The metric times a non-canonical path; site links never point there.
- The redirect hop is missing from `ep_site_player_profile`.
- Every profile read is two requests against the page limiter and the "per page render" ratio.

The seed also filters only `isPublicProfile: true` instead of the single predicate `PUBLIC_PROFILE_WHERE` (code-standards, 40c rule "do not rewrite the condition in a new module").
Fix: `findMany({ where: { id: { in: fx.playerIds }, ...PUBLIC_PROFILE_WHERE }, select: { id: true }, orderBy: { id: 'asc' } })`, then `playerSlugs: rows.map((p) => publicPlayerSlug(p.id))` from `@kamito/shared`. Optionally pass `{ redirects: 0 }` on that GET and count any 3xx as a counter, so a slug regression shows up.

**M2. The page mix changed (5 → 7 reader pages), and the docs do not say the result is no longer comparable with p16.** `scripts/load/matchday-churn.k6.js:16`.
Readers now pick from 7 pages, so each old endpoint gets 5/7 of its previous traffic. `site_*` page totals and `upstream / pages` now include the profile pages, which use different loaders. Per-endpoint p95 against the p16 baseline is no longer like for like, and the aggregate ratio is not comparable at all.
Fix: either add `READER_PAGES` (env, default = all 7) so a p16-shaped run is possible, or add one sentence to `docs/deployment-e2e-testing.md` (k6 paragraph): compare only per endpoint, and do not compare totals or "per page render" with p16.

**M3. Parent req 11 names "auto-refresh"; neither the k6 script nor the docs cover it or record it as a boundary.** `phase-40-runtime-client-and-release-hygiene.md:46`.
A board tab refreshes itself every `matchdayRevalidateSeconds`. Each refresh is `GET /api/health` followed by a `router.refresh()` RSC request (`components/common/auto-refresh.tsx`). That steady load from TVs and open tabs is the real match-day pattern. k6 fetches only the board HTML. The 40e spec quietly narrowed req 11 to board and profile, and only "account" is recorded as a boundary.
Fix: add `board_refresh` (`http.get(`${base}/board`, { headers: { RSC: '1' } })` plus `/api/health`), or record "auto-refresh not modelled" next to the account boundary in the changelog and in deployment-e2e-testing.

**M4. A stale 40a "chờ merge" marker is left in a doc that 40e edited.** `docs/auth-and-rbac.md:445` still says "(`bull-board-readiness.ts`, phase 40a, chờ merge)". 40e changed the 40a marker at line 672 of the same file but missed this one. 40a has been on main since 27edbef. Fix: "đã merge vào `main`".

## Low

**L1. Phase 38 and V1 markers are stale. The dev flagged two; I confirmed them and found two more.** Phase 38 is on main (ef9ff45, 6e69bd3) and V1 is on main (f0f9f39; `git merge-base --is-ancestor ed4b76a main` is true).
- `docs/auth-and-rbac.md:673`: 38c "`w8/p38-int`, chờ merge".
- `docs/development-roadmap.md:163`: 38c "chờ merge".
- `docs/development-roadmap.md:171`: "Phase 38 … `w8/p38-int`, chờ merge".
- `docs/development-roadmap.md:12`: V1 "**chưa merge vào `main`**".
- `docs/project-changelog.md:148`: phase 38 "chưa merge vào `main`, chờ duyệt". The changelog header excuses old "chưa commit" lines only, not "chưa merge".

Fix: a one-line status per marker (38: ef9ff45; V1: f0f9f39). This can be done in 40e, since it is a docs-only phase, or as a follow-up owned by the lead.

**L2. The standalone paragraph says something about the Dockerfile that is not true.** `docs/deployment-guide.md:65` says "chép `.next/static` và `public` … (đúng như Dockerfile)". `docker/client.Dockerfile:15-16` copies only `.next/standalone` and `.next/static`; `apps/client/public` does not exist in git. The same paragraph names the env as `SSR_SECRET`; the client reads `SSR_INTERNAL_SECRET` (`apps/client/src/lib/server-env.ts:19`). Fix: say "chép `.next/static` (client không có thư mục `public`; nếu sau này thêm, Dockerfile cũng phải chép)" and use `SSR_INTERNAL_SECRET`.

**L3. The note on the C11 links is wrong.** The five replaced links now read "(file không còn trong repo)" ("the file is no longer in the repo"). `git log --all` shows that path never existed, as the dev report says. Fix: "(báo cáo chưa từng được commit; số liệu ở [nhật ký 261125](./journals/261125-client-final-gates.md))". That points readers to the journal that does hold the C11 numbers.

**L4. The gap records are scattered, and the changelog misses two of them.** The changelog "Ghi nhận, chưa làm" section lists prismaListQuery, browser DSN, AppSetting and 40c matrix. It does **not** list:
- the k6 run not done (it appears only in deployment-e2e-testing and the roadmap line);
- the Docker image not built (it appears only in deployment-guide).

The phase file only changed its status line; it has no Result/Gaps section. Recording is honest overall, but a reader of the changelog alone would miss both. Fix: add the two bullets to the changelog and a short "Result" block to the phase file (method: manual server.js on ports 3497/3498; k6 and Docker absent).

**L5. U+200D (ZWJ) will flag emoji ZWJ sequences.** Examples are family and flag sequences in CMS seed copy or i18n. There are 0 today, and the allowlist is per path and code point, which is enough. Note only: keep allowlist entries narrow, and do not drop ZWJ from the set.

**L6. Robustness of the local run.**
- Any tracked file missing from the working tree (an unstaged `rm`) makes the whole run exit 2 with ENOENT. CI is not affected.
- `col` is a UTF-16 index, so it is off by one per astral character earlier on the line. This matches VS Code.

Fix (optional): skip `ENOENT`, or read through `git cat-file --batch`.

**L7. No test exercises the real CLI path.** Tests inject `list`, `read` and `log`. "Red on a planted fixture" (the success criterion) is shown only through `run()`. A small test could spawn `node scripts/check-invisible-characters.mjs` in a temporary `git init` directory with one planted file and assert exit 1. That would also guard against main-guard regressions.

**L8. Doc placement.** The new 40e k6 and Lighthouse sentences are put at the start of older 2026-11-20 paragraphs (`deployment-e2e-testing.md:52,58`). They read as if the 11-20 smoke run belonged to 40e. Fix: give each its own paragraph.

**L9. The dev report says "repo now has 38 migrations".** `packages/db/prisma/migrations` has **37** directories, which matches the changelog's "tổng 37". The 38th tracked `.sql` is `spikes/better-auth-nest/prisma/migrations/…`. The docs themselves state no number, so this affects only the report.

## Info
- The U+00A0 exclusion rationale ("Vietnamese copy uses it") is not supported by the repo: 0 occurrences. Allowing it is harmless.
- `plans/**` is excluded. Agents read plans heavily, and invisible tag characters there are a prompt-injection channel rather than a source-code one. The decision is defensible for CI, but a non-blocking warning mode for `plans/` would cost little.
- CI placement (build-test job, after install, before audit) is fine. A lighter job (gitleaks) would fail faster, but this is not needed.

## Edge cases checked (no issue)
- Skip rules: `plans/` uses a root-relative prefix, and `apps/plans/x` is not skipped (tested). The binary list covers every binary extension in git (png 225, ico 1). There are no submodules or symlinks (mode 160000/120000).
- Windows: `git ls-files` returns forward slashes. CRLF does not matter (`\r` stays at the end of the line; 0 CRLF files anyway). Lowercase drive and junction main-guard both run main.
- Exit codes: 0 clean, 1 hits, 2 internal failure (git missing or read error), shown with a planted file.
- The k6 script runs only through the runner, and the runner refuses a non-local DB or Redis (`run-matchday-load.mjs:15-23`). There are no prod targets, and the world file is still mode 0600. There are no k6 thresholds; pass or fail is decided by the runner, as before.
- 40a/40c doc facts match the code: `suppressed` carry-over (`error-report-throttle.ts` `pending → released`), REPEATABLE READ in `public-player-results.query.ts:11`, the 5 s list transaction note (code-standards:337), and the `prismaListQuery` READ COMMITTED row (:320, :339).
- The tab rename to "Lịch thi đấu" matches `event-hub-page.tsx:36`. Only the archive still says "Lịch & kết quả", which is historical and fine.

## Recommended actions
1. H1: widen the code-point set (one line) and the test, and update the deployment-guide list.
2. M1: seed `publicPlayerSlug(id)` with `PUBLIC_PROFILE_WHERE`.
3. M4 + L1: fix the stale merge markers (one line each).
4. M2/M3: write down the comparability and auto-refresh boundaries, or add `READER_PAGES` / `board_refresh`.
5. L2–L4, L8: small wording fixes.

## Unresolved questions
1. Should the phase 38 and V1 stale markers (L1) be fixed in 40e, or does the lead own them?
2. Should 40e model board auto-refresh (M3), or record it as a boundary?
3. Keep `plans/**` fully excluded, or warn on tag characters there?
