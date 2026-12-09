# Phase 00 — Land W8 branches and W8 regression gate (Wave V0)

Cook: `/ck:cook --auto F:/wtt/plans/261204-1108-vttf-boss-feedback-priorities/phase-00-land-w8-branches-and-regression.md`
Blocked by: owner approval of the W8 landing (plan.md row V0). Blocks: V1 merges to `main` (V1 may develop in worktrees from the landed commit, see Next Steps).
Executed by: lead (picks) + `tester` (gate). Fixes go to the owning W8 phase agent, never to the tester.

## Context Links
- `plans/261130-0948-match-day-hardening-and-feature-program/plan.md` — "W8 phases", "W7 result" (gate format), "Session 7" (lead decisions, 5 open owner items)
- W8 phase files `phase-35a…39-*.md` and reviews `reports/code-reviewer-261204-p3*.md` (same plan dir)
- Gate format: `reports/tester-261204-w7-regression-gate.md`, `phase-15-w1-w2-regression-gate.md` (same plan dir)
- Worktrees: `F:/wtt-wt/{p35a,p35b,p36a,p36b,p36c,p37a,p37b,p39}` (one per `w8/*` branch)

## Overview
Priority P0 · status **DONE** (2026-12-04; landed on `main`; push now confirmed in remote history) · effort M (picks + per-branch checks ~2 h, gate ~5 h wall clock).
Cherry-pick the eight reviewed W8 branches onto `main` in the decided order, check each step, then run one W8 regression gate on the landed tree. No push.

## Key Insights
- Branches are **stacked**, so whole-branch ranges would re-apply commits. Verified 2026-12-04 by `git patch-id`: `a43956e` ≡ `fa9b5dc`, `b5cbae6` ≡ `8f617a7`; `w8/p36c`, `w8/p36b`, `w8/p39` contain `dc5af19`; `w8/p35b` contains p35a. Pick the **14 own commits** below, not ranges.
- Dry run (temporary detached worktree from `af3e7ed`, removed afterwards): all 14 commits apply; the only 2 conflicts are plan report files already saved on `main` by the lead (`…/reports/code-reviewer-261204-p36a-content-media-tails.md` at `8f617a7`, `…/reports/code-reviewer-261204-p35a-admin-match-day-correctness.md` at `a39f593`). Result: 245 files, +5034/−1099.
- **No W8 branch adds a Prisma migration** → no rollback rehearsal; gate item 5 becomes "migration count unchanged".
- Picks also bring W8 phase-file status notes and 5 developer reports into `plans/261130-…/`; neither `plan.md` is touched.
- `main` has uncommitted lead edits (`plans/261130-…/plan.md`, this plan dir). Picks do not touch them; do not stash or overwrite them.

## Requirements
- F: land exactly these commits, in this order, with `git cherry-pick -x` (keeps the source SHA in each message):

| # | Branch | Commits to pick | Skip (already applied) | Expected conflict |
|---|---|---|---|---|
| 1 | w8/p37b | c0cbb80 29afb7c | — | none |
| 2 | w8/p36a | dc5af19 8f617a7 | — | plans report (keep `main`) |
| 3 | w8/p36c | 9eb3d2b fa9b5dc | dc5af19 | none |
| 4 | w8/p36b | 86bc977 | a43956e b5cbae6 9eb3d2b dc5af19 | none |
| 5 | w8/p37a | 00f27b5 89888a9 | — | none |
| 6 | w8/p39 | 4fc11a8 7bc7f10 | 8f617a7 dc5af19 | none |
| 7 | w8/p35a | 2689b29 a39f593 | — | plans report (keep `main`) |
| 8 | w8/p35b | 40aed7d | 2689b29 a39f593 | none |

- NF: process-only env; never edit `.env` or any `test-results/**/test.env`; gate DB name must end in `_test`; no push; no branch or worktree deletion (owner decides).

## Architecture
Linear history on `main`: base `af3e7ed` (or later docs-only commit) → 14 picked commits → optional gate-fix commits (`test:`/`fix:`) → gate report commit (`docs(plan): …`). Run dir `test-results/gate-w8-<yymmdd>/` holds logs. Failure routing: failing file → owning W8 phase (file list in its phase file) → `debugger` diagnosis → owner agent fix → rerun that layer from the start.

## Switch
None added here. W8 brings its own reviewed defaults: P39 private imports behind env `S3_IMPORTS_PRIVATE` (unset = current public-bucket path); P37a 0/0 = 0 and P36c `CONCURRENT_UPDATE_RETRY` are unswitched lead decisions from Session 7 (reversible only by revert).

## Related Code Files
- Modify: none by hand. Source/test/docs changes arrive only through the picked commits.
- Create: `plans/261204-1108-vttf-boss-feedback-priorities/reports/tester-<yymmdd>-w8-regression-gate.md`; run dir under `test-results/`.
- Delete: none.
- Must not touch: both `plan.md` files (lead records results), `.env`, `test-results/**/test.env`.

## Implementation Steps
1. Preflight: `git status --short` (only the lead's plan edits); every `git -C F:/wtt-wt/<p> status --short` empty; `git rev-parse HEAD` recorded as BASE; no other agent editing `main`.
2. For each row of the table: `git cherry-pick -x <commits…>`.
   - Conflict only under `plans/`: for each file, `git checkout --ours -- <f>` if it exists in HEAD, else `git rm -q <f>`; `git add`; `git -c core.editor=true cherry-pick --continue`.
   - Any conflict outside `plans/`: `git cherry-pick --abort`, stop, report BLOCKED with the file list.
3. After each branch: `git cherry -v HEAD w8/<b>` must show no `+` line, except `8f617a7` / `a39f593` (their plan file was resolved to `main`). For those two, `git diff <source sha> <picked sha> --stat` must list only `plans/` paths.
4. After each branch: `pnpm turbo run build --filter="./packages/*" && pnpm typecheck && pnpm lint`. Red → `git reset --hard <last green SHA>` (local only), report to the owning phase.
5. After each branch, focused tests (gate DB): the specs that branch added (they exist only after the pick, not on `af3e7ed`) —
   p37b `apps/api/test/draw-placement-reopen-contention.e2e-spec.ts`, `src/modules/draws/best-placed-fill.test.ts`, engine `group-places-layout.test.ts`;
   p36a/c/b `apps/api/test/{content,media-import,ranking,schedule,draws-groups,entries-events}-committed-tails.e2e-spec.ts`, `auto-schedule-loader-query-count.e2e-spec.ts`;
   p37a `team-tie-scoring-policy.e2e-spec.ts`, engine `*-zero-denominator.test.ts`, `scripts/check-group-standings-drift.test.mjs`;
   p39 `public-account-registration-receipt-slow-storage.e2e-spec.ts`, worker `payment-receipt-orphan-sweep.test.ts`, shared `storage-env.test.ts`, `object-storage/move-objects.test.ts`, client `receipt-storage-guard.test.ts`;
   p35a/b `pnpm --filter @kamito/admin test` + `session-grid-refresh`, `ranking-board-page-reset`, `shared-ui-parts` browser specs.
6. Gate (W7 format, strictly sequential, one tree revision): see Success Criteria items 1–7.
7. Commit the gate report (`docs(plan): record W8 gate result`). Lead then updates `plans/261130-…/plan.md` W8 rows to "landed (<sha>)".

## Result (2026-12-04)
- Landed on local `main`, `cherry-pick -x`, 14 own commits, not pushed. SHAs: p37b `6a05cbb d5613c9` · p36a `fe5b366 be693e8` · p36c `16043b7 a2f1af8` · p36b `38db6d6` · p37a `5098f1f c5530ef` · p39 `58bdf67 bd44c61` · p35a `c4c5106 c0801c8` · p35b `3ef3f2b`.
- Integration fix `362c9dd`: placement timing spec builds its qualifier service with `CommittedWriteRunner` after p36b.
- CSP fix `2646eaa` (pre-existing bug, not W8): `img-src` allows `blob:`; receipt downscale failed under `CSP_MODE=enforce`, which W7 did not run.
- Gate: **GREEN on 2646eaa**. Layers 3 and 4 rerun on 2646eaa; layers 1, 2, 5, 6, 7 green on 3ef3f2b (client-only diff after). Gaps: drift check vacuous (0 groups on gate DB); production drift dry run still owner action. Report: [tester-261204-w8-regression-gate](reports/tester-261204-w8-regression-gate.md).

## Todo List
- [x] Preflight + BASE recorded
- [x] Picks 1–8, each with cherry check, build/typecheck/lint, focused tests
- [x] Gate items 1–7 (verdict and gaps in Result)
- [x] Report committed (`7e0273c`). Not pushed: owner action

## Success Criteria
Gate GREEN on the landed SHA, every item recorded like the W7 table:
1. [x] `pnpm turbo run lint typecheck --force` 18/18; `pnpm turbo run build --force` 9/9 (run on 3ef3f2b; client-only change since).
2. [x] Root `pnpm test` (turbo, all packages) + `node --test "scripts/**/*.test.mjs"`; counts ≥ W7 counts plus new W8 tests (run on 3ef3f2b; API 1414 pass, scripts 45 + 1 skip).
3. [x] `NODE_ENV=test pnpm test:admin-browser` all pass (285/285 on 2646eaa); admin full-flow desktop + mobile pass, fixtures cleaned.
4. [x] Client Playwright production mode, CSP enforce: 247 pass, 0 fail on 2646eaa. `auth.login.ipMaxAttempts` raised to 500 on gate DB and recorded.
5. [x] `prisma migrate status` on the gate DB: 32 migrations, up to date; no new migration folder.
6. [x] Opt-in timing spec: 2/2 pass; placement 483 ms median, assignBestPlaced 0.2 ms median (no threshold).
7. [x] Read-only drift script run: exit 0, drift 0. **Gap:** gate DB has 0 groups, so the drift count is vacuous. Real count needs a populated DB or the production dry run (owner).
Flakes: rerun once, report both runs (W7 rule); a red rerun is a failure.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Hand-merging a code conflict silently changes reviewed code | L×H | Only `plans/**` auto-resolved; anything else aborts |
| Stacked commit picked twice | M×M | Explicit 14-commit list; `git cherry` check per branch |
| Gate interleaved with V1 test runs on shared ports/DB | M×M | V1 runs no Playwright/admin-browser/full-flow until the gate ends; separate `_test` DBs |
| 0/0 = 0 policy (P37a) changes qualifiers on real data | M×H | Drift script here + owner production dry run before deploy |
| Rollback needed after landing | L×M | Nothing pushed: `git reset --hard <BASE>`; after push, `git revert` the picked range newest first (no migrations, so code-only) |

## Security Considerations
Secrets only from the ignored test env; logs print `pnpm db:print-target`, never connection strings. P39 private imports stay off (`S3_IMPORTS_PRIVATE` unset) — the gate must not set it.

## Phases 38 and 40 of the 261130 program (still pending)
- **38 Team and officials follow-ups — run before V2 (recommended).** It edits public team queries, admin roster/entries-tab UI and umpire scope. V2a (`Entry.unitId`, entries tab) and V2e (team sides by lot, `teamRosterMax`, `team-roster.service.ts`) edit the same areas; doing 38 first avoids two agents in those files and lets V2e build on the settled roster contract. Its conditional migration (normalised team names) would otherwise collide with the V2/V3 migration order.
- **40 Runtime, client and release hygiene — may run beside V2, must finish before V4 and before the GĐ1 release gate.** V2 is engine/API/admin; 40 is runtime, client loaders, sitemap, error pages, k6/Lighthouse. It overlaps V1 (client) and V4 (public match page), so start it after V1 lands. Its full release gate supersedes this W8 gate for release purposes.

## Next Steps
- V1 phases may start in their own worktrees (`F:/wtt-wt/v1-p01x`, branch `v1/p01x`) from the landed SHA as soon as step 5 of the last branch is green; they merge to `main` only after this gate is GREEN.
- Owner actions carried over (not blocking the gate): Session 7 items 1–5; production drift dry run; keep or remove `w8/*` branches and `F:/wtt-wt/*` worktrees.

## Unresolved questions
1. Owner veto of P37a 0/0 = 0 still open: landing proceeds (lead decision, reversible by revert of `00f27b5`/`89888a9`)? Default: land, record.
2. Push and first CI run after the gate: owner action, not this phase.

## Lead decisions (Session 2 — override defaults above where they differ)
- Land as planned; 0/0 = 0 stays (revertible, owner confirmation still open). Run program phase 38 before V2; phase 40 alongside V2, done before V4.
See [decisions](decisions.md).
