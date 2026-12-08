# Phase 07 tail fixes: implementation report (2026-12-08)

Branch `v7/07-tail` from main db43521. No push, no merge. Main checkout untouched.

## Commits
- a415c61 test(api): session-lifecycle admin race no longer depends on other admins (07.1)
- f1a571b feat(live-scoring): optional refusal of points after finish, live finishedAt in state (07.2 API + shared)
- 3446261 feat(umpire): finished-match block on phone, live finish state, tab-owner wake beat, precise SET trim, 404 handling (07.2 UI + 07.3 together; same files)
- d25529d feat(worker): retention switch (07.4)
- docs commit: match-results, umpire guide, deployment-env-reference, phase 39 note, changelog (07.5 doc line included)
- this report

## Files
- 07.1: apps/api/test/session-lifecycle.e2e-spec.ts (bystander admins parked and restored in finally; precondition assert moved inside try)
- 07.2 API: live-point.service.ts, live-point-errors.ts, live-point-view.ts, match-progress-apply.ts (returns finishedAt change), shared live-scoring-contract.ts, officials-settings.ts (+test); new test live-point-finished-lock.e2e-spec.ts
- 07.2 admin: live-point-view.ts, live-point-flush-plan.ts, umpire-scoring-page.tsx, umpire-finish-bar.tsx, test/browser/umpire-point-support.mjs (fake), new umpire-finish-lock.browser.mjs
- 07.3: use-umpire-tab-owner.ts, live-point-flush-plan.ts, live-point-queue-helpers.ts, use-live-point-queue.ts (190 lines, unchanged count), tests
- 07.4: shared data-retention-settings.ts (+test), app-setting-registry.ts (+2 lines), index.ts (+1 line), worker pending-registration-retention.ts (+test), public-mail-worker.ts (100 lines)

## Deviations from plan
- Switch design: setting `liveScoring.refuseTapsAfterFinish` lives in officials-settings.ts (existing file, group event; no registry edit). State gets `finishedAt` always (L1 fix, applies regardless) plus `lockedAfterFinish: true` only when the setting is on; the phone blocks taps only on `lockedAfterFinish && finishedAt`, so default behaviour is unchanged. Setting read before the transaction (no cache in AppSettingsService).
- 07.4 predicate narrowed to `feeVnd = 0` registrations. Reason: receipt retention clears receiptKey/receiptUploadedAt 30 days after event end, so a fee row whose receipt was cleared looks receipt-free; my first test run flaked on exactly this (parallel receipt retention cleared a fixture receipt, purge then closed it). Fee rows are never touched now. Claims: NEW_PROFILE PENDING older than days.
- Setting description text adjusted accordingly.
- 07.2 and 07.3 in one commit (overlapping files).
- ui-consistency:adjusting skill not present in .claude/skills; followed the checklist in the phase file (reused UmpireAlertSlot, no new CSS, Vietnamese copy, no layout shift check in browser spec).
- Test DB kamito_tt_w1p39_test was behind 2 migrations (20261207130000, 20261207130100); I ran `migrate:deploy` on it (additive). Also built shared, db, competition-engine, ranking-engine, ui-tokens locally in the worktree.

## Tests (test.env, DB target kamito_tt_w1p39_test)
- API e2e: session-lifecycle 9/9 twice; new live-point-finished-lock 3/3; live-point-guards, -scoring, -round2, -scoring-decide-and-public, -desk-override, match-finish-and-duration, schedule-forecast, match-play-end unit: 50/50 green.
- shared: 419/419 (incl. data-retention-settings, officials-settings). Typecheck, build ok.
- admin: typecheck, lint, build, node tests 342/342 (new tapBlock, N3, N5, MATCH_FINISHED cases).
- worker: src/public-mail 60/60 three runs in a row (new purge test: off, dry-run, apply, exclusions, idempotent, silent redrive); lint, typecheck, build ok.
- api: lint, typecheck, build ok.
- Browser: NOT run. umpire-finish-lock.browser.mjs and the fake were syntax-checked (`node --check`) only; lead to run umpire-finish-lock, umpire-point-scoring, score-drawer-hardening at 360/390/1440. The existing finish test in umpire-point-scoring now flows through live `finishedAt` + reload; expected to pass but unverified.

## Open questions
1. Fee registrations (feeVnd>0) stuck PENDING after event end keep gender/birth date forever; owner may want a rule for them (e.g. only when paymentDueAt long passed and no paidAt) once receipt-retention interplay is decided.
2. Purge days origin/placeholder 365 still owner decision; answers/partnerFullName/proposedFullName not cleared (phase 39 scope).
3. N2 heartbeat not covered by an automated test (no pure helper, per plan).

**Status:** DONE_WITH_CONCERNS
**Summary:** 07.1-07.5 implemented and committed on v7/07-tail; API/shared/admin/worker targeted tests, lint, typecheck, build green.
**Concerns:** Browser specs unrun. Purge narrowed to fee-free registrations (receipt-retention interplay). Ran migrate:deploy on the shared _test DB.

## Fix round (after review 8.5/10 and gate)
- Red at 360px, `umpire-point-scoring` finish test (left column y 98 to 60): not caused by a reload dropping a row. At 360x640 the page is 678 px tall (38 px taller than the screen, pre-existing). A click on the finish bar can scroll the page by 38 px, and whether that scroll persists is timing dependent. Reproduced 3 of 4 runs, and also on the db43521 sources (scrollY stayed 38 in one run there), so it is flaky on main too. Boxes are now compared by page position (`pagePos` in `umpire-point-support.mjs`, y + scrollY) in both the old and the new spec; the assertion still catches any real layout shift. I did not shrink the 88 px reserved alert slot (not approved). Option if you want the overflow gone: lower `.alertSlot` min-height or `.side` min-height at 640 px height.
- M1: dry run now reports `count()` of the whole backlog; sample is `take: 50`. Apply stays bounded (200).
- M2: narrowing kept; acceptance and the open owner question (stale fee registrations) recorded in the phase 39 note and the runbook.
- L1: `manualFinish` computed once before the loop (stamp on a match not decided before the batch); new e2e case: decided match, batch [UNDO, POINT] with the lock on returns 200 and `finishedAt: null`.
- L2: `purgeStalePending` takes an optional 4th argument `only` (ids, tests only); the worker test runs every mode scoped to its own rows and asserts exact counts.
- L5: `umpire-finish-lock` spec now also runs at 1440.
