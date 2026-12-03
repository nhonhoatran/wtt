# Lead hand-off: program paused at 2026-12-03 12:11 (user out of tokens)

## Where it stopped
- **On main, not pushed (HEAD at the time of this note):**
  - W1–W6 are done.
  - In W7, 31a, 31b, 32a, 32b, 33a, 34a and 34b have landed:
    - 31a dfc7aa1
    - 32a 54ba3d4
    - 34a a26b465
    - 31b 56a1c1e
    - 34b 14ca4e9
    - 33a e144604
    - 32b de2fd32
  - W7 docs pass: e453666. It leaves two 33b placeholders, in match-results.md and architecture-players-and-imports.md.
- **33b (admin tie drawer):** built and reviewed, then stopped in the middle of its fix round.
  - The work is uncommitted in worktree `F:\wtt-wt\p33b` (branch `w7/p33b`, base 57a9738).
  - Test env: `test-results/261130-w1-p33b/test.env` (DB `kamito_tt_w1p33b_test`, Redis 13).
  - Review: `reports/code-reviewer-261203-p33b-admin-tie-drawer.md`.
  - The fix-round edits are partly applied; their state is unknown. The agent was adjusting tests for the close-button name and for "Nhập" on rubber 1 for an amend holder.

## To resume 33b
1. Run `git -C F:/wtt-wt/p33b status` and `diff` to see what the fix round got to.
2. Finish the fix round (the list below), then run:
   - admin typecheck, lint and unit tests (Git `usr\bin` on PATH);
   - the `tie-score-entry` browser spec and the regression browser specs (NODE_ENV=test);
   - the scan.
3. Rebase onto main (stash, rebase, pop), append "Lead follow-up" to the review, then run `land-phase-on-main.sh 33b AA w7 "feat(admin): tie drawer, rubbers, team standings and tie sheets"`. The scratchpad scripts may be gone after a reboot. They are: make-phase-test-env, run-api-specs-on-phase-db, scan-changed-files-for-invisible-chars, land-phase-on-main.
4. Note in phase-33b that `results-workspace.tsx` is unchanged on purpose: `onConfirmed` is called only once the tie is OFFICIAL.

**Fix-round list, from the review plus the lead's decisions:**
- **I1:** a separate back-guard text for ties, `TIE_DISCARD_CONTENT` ("Bấm \"Lưu\""), passed as a content getter in the 3rd argument of `useDrawerBackGuard`.
- **I2:** `canEnterRubber` needs players on both sides, plus an info alert to pick Đôi 1/Đôi 2 first; add a 4S1D test.
- **I3:** "Lưu" is disabled while the rubber is not dirty.
- **I4:** switching rubbers while dirty goes through the discard prompt.
- **I5:** the abandon modal shows `conflictText`, with `onReload`.
- **Minors:**
  - line-up selects exclude players already picked;
  - hide "Xem" on a SCHEDULED rubber;
  - invalidate `scheduleKey`;
  - add the missing space at print-page:65;
  - the mock returns RUBBER_OUT_OF_ORDER and TIE_DECIDED;
  - a hint to re-confirm a rubber on a tie that was reopened and is still decided.
- **Pre-existing flake** in `phone-score-entry-quick.browser.mjs:25-41`: wait for `toBeFocused()`, then use `expect.poll`.

## After 33b
- **Docs:** replace the two 33b placeholders, and the note in scheduling.md that the admin print page shows rubber rows only once 33b lands.
- **W7 gate (tester):**
  - lint, typecheck and build;
  - root turbo test;
  - admin browser and the admin full-flow;
  - client Playwright in prod mode;
  - a rollback rehearsal of 20261203100000_add_team_events on a `_test` DB;
  - a new client spec in which a rubber is saved from the desk and the tie page and team page refresh (34b I2b).
  
  Then record the W7 result in plan.md and write a journal.
- **W8 (cleanup):** detail it from the W8 notes in plan.md and from the "Lead follow-up" sections of every W7 review report (31a…33b), then run it.

## Standing rules (unchanged)
- `--auto` stays on: take the recommended options.
- One conventional commit per phase, straight to main. No push.
- `_test` DBs only.
- Max 3 implementers.
- Files under 200 lines.
- No invisible characters.
- The Bash tool is broken (CLAUDE_ENV_FILE too long). Use PowerShell and general-purpose agents.
- Agents sometimes create empty stray files at the root of F:\wtt through relative paths. Check `git status` and delete 0-byte strays.
- Unused worktrees and test DBs can be cleaned up, but delete DBs only with the user's OK.

## Owner actions (also in plan.md)
- Push main.
- Deploy the migrations outside match hours, with lock_timeout.
- The W6 and W7 migrations.
