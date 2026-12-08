# V3 Wave: CCCD Import, Annual Membership, Entry Gate, and 40e Integration (03a, 03b, 03c, 40e)

**Date**: 2026-12-07 18:41
**Severity**: High
**Component**: VTTF plan 261204-1108 phases 03a, 03b, 03c; plan 261130 phase 40e. Integration branch `v34/int` at `7c12fec`, on top of `main` `f8b13d7`
**Status**: Built, reviewed, fix rounds done. Integration gate not run on `v34/int`. Not merged to `main`

## What Happened

The V3 chain added three features in order. 03a stores national ID numbers (CCCD) encrypted and adds a player-only import. 03b adds one membership row per player and year, with a QR code for the membership fee. 03c adds a switch that blocks entry until the player has a membership for the event year. 40e (invisible-character guard, load coverage, docs) was built in its own worktree and merged into the same integration branch.

Each phase went through a code review and at least one fix round. Both migrations (38 `20261207130000`, 39 `20261207130100`) are additive and have rollback SQL in comments, rehearsed on a `_test` database. The rehearsal of 03b caught a CHECK bug: `length(trim(note)) >= 3` lets a NULL note through, so the CHECK now uses `coalesce`.

## Review Results

| Phase | First review | Fix round 1 re-review | Fix round 2 | Biggest finding |
|---|---|---|---|---|
| 03a | 7/10 | 8.5/10 | Two items left (duplicate twins, retention strip), fixed | High: cache-tag rule missing, CI red |
| 03b | 7.5/10 | 8/10 | Two new Mediums fixed (code cancel, bulk year) | High: merge silently dropped a coded row |
| 03c | 7.5/10 | 8.5/10 | Four Lows fixed | High: team re-confirm skipped the gate |
| 40e | 7.5/10 | Fixed in `4a903ba` | n/a | Guard set missed a hiding technique; k6 timed a redirect |

Fix-round-2 results have no new score; the reports list each fix and its test.

## Bugs Found by Review

**03a: commit did not match preview.** The import matches a row against a profile index that is reloaded for each batch of 200. A new profile created by batch 1 was visible to batch 2. Two rows with the same name, gender and birth date, one with a CCCD and one without, validated as two new people. At commit, the second row linked to the profile created by the first and wrote its CCCD there. The outcome depended on where the 200-row boundary fell. Fix: profiles created by the same job are excluded from the index at every batch, and two new people with the same key in one file are an ERROR at any batch size.

**03a: other found during review.** The template's sample CCCD (`000000000000`) was accepted, so a left-in sample row would create a fake identity. Row messages carried the last four digits to roles that only had `tournaments.read` (RESULTS_OPERATOR, UMPIRE). Removing a CCCD left its hash and last four in every import row forever. Setting a CCCD did not lock the player row, so it could race a merge. All fixed.

**03b: merge dropped an issued code.** When both profiles had a row for the same year, the rule deleted the PENDING row on the other side, even if it held a transfer code the visitor had already been given. Money could arrive for a code that no longer existed, and the merge audit did not store the code. Fix: such a merge is refused with 409 `MERGE_CONFLICT` (`MEMBERSHIP_CONFLICT`), and the audit stores full rows.

**03b: the exit was missing.** Refusing the merge left no honest way out. An unpaid code could only be cleared by recording a false payment. Fix: a separate "Hủy mã" action (`cancel-code`, audit `membership.codeCancel`) clears the code on a PENDING row.

**03b: bulk actions overwrote paid rows.** A bulk WAIVED over a PAID row set `paidAt` to null, and the audit could not restore it. Fix: decided rows are skipped and reported. Switching between paid and waived needs an explicit undo.

**03b: bulk during a code search used the wrong year.** A code search found a 2042 row, but the bulk bar used the selected year 2043. A PAID row was created in 2043 next to the untouched 2042 PENDING row. Fix: the bulk bar is hidden while a code search is active.

**03b: bulk ran about 400 sequential queries in a 5 s transaction.** Fix: explicit 30 s timeout and a prefetch of existing rows.

**03c: team re-confirm skipped the gate.** A withdrawn team was re-confirmed while the switch was on and returned 200, although one member had no membership. Fix: re-confirm reads the roster and runs the same gate, non-overridable.

**03c: visitor doubles submit was an oracle.** A visitor with a stranger as partner got 422 `MEMBERSHIP_REQUIRED` or 201, which revealed whether the stranger had paid. Fix: submit checks only players the visitor owns. Partners are checked at approve. The visitor may pay before a refusal at approve; accepted.

**03c: visitor copy named no year.** A visitor registering for an event starting in January would pay the current year's fee and still be refused. Fix: the issue carries the event's start year, the copy names it, and the account section lists the years that can take a request.

**40e:** the guard's character set missed a code-hiding technique, and the k6 player-profile metric timed the redirect, not the page. Both fixed in `4a903ba`.

## Technical Details

- Migrations 38 and 39 are additive. `migrate deploy` re-applied after each rollback rehearsal, and `prisma migrate diff` was clean.
- Env: `PLAYER_IDENTITY_ENC_KEYS` and `PLAYER_IDENTITY_HMAC_KEY` are optional. Both absent means the CCCD feature is off. Only one present means the API refuses to boot.
- Gap: `docker-compose.yml` and `.env.example` on `v34/int` do not list the two identity keys. Dokploy does not inject variables that compose does not list, so this must be fixed before CCCD is enabled on prod.
- Per-phase test runs (`_test` databases): lint and typecheck green. The known pre-existing failure `session-lifecycle` ("never leaves zero active admins") fails on clean `main` too and is not caused by V3. Worker tests that need Redis or Mailpit need the test env. Two engine timing tests were flaky under parallel load in 03b.
- Docs: new `docs/membership-fees.md`. Updated players and imports, auth and RBAC (settings and permissions), data and media (migrations V3), registration payments, online registration, env reference, migration runbook, changelog and roadmap. Every file is under 800 lines. No link checker exists in the repo; a throwaway check over `docs/` found no broken links or anchors.

## Known Limitations

- The integration gate on `v34/int` (full API suite, admin and client browser specs listed in each phase report) has not run. Run it before merging to `main`.
- 40e: no k6 run and no Docker image build on this host (no Docker or k6). Load numbers and the p16 comparison are not recorded.
- 03a: a resumed commit does not refresh public tags for batches written before the crash. Impact is low because imported profiles are never public.
- 03a: no key-rotation tool, no search by CCCD, no photo zip import.
- 03b: no bank-statement reconciliation, no child fee, no yearly Excel export. Membership payments are matched by hand.
- 03c: no report of players in an event who lack a membership after a late switch-on.
- 03c: a visitor can pay for an owned player, then be refused at approve because a stranger partner lacks a membership.

## Lessons

- Most review findings were cross-path problems: batch boundary, merge, re-confirm, retention sweep. Unit tests on the main path missed them. Each state-changing rule now needs a check for every path that writes the same data.
- For each refusal the operator sees, check that a legitimate exit exists. The merge rule and the "Hủy mã" action came from exactly this check.
