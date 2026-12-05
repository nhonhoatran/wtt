# V2 Group A Gate: Units (02a) and Lots (02d)

**Date**: 2026-12-05 15:30
**Severity**: High
**Component**: V2 phase 02a (units catalog, player unit history, entry unit, backfill script), 02d (disqualified-loss points, automatic lot, manual tiebreak), integrated on `v2/a-int`
**Status**: Gated. Owner review before merge to main is pending

## What Happened

Group A is integrated on `v2/a-int` at b96c378, on top of main b15f395. The merge was clean, and the shared lot i18n keys are byte-identical on both branches. The first gate was red. A mobile client spec failed because the 02d lot badge widened the rank column and the final best-placed table overflowed at 390px. Fixed in c03c62d. The rerun is 264 pass, 0 fail, 30 skip.

## The Brutal Truth

We had the risk written down and still didn't test it. The phase risk table says "strict import header breaks old files", but we only tested the 15-column template. Review found that a pre-deploy export with `Trạng thái` in column 16 is refused outright on re-import. The 02d manual tiebreak was worse. The modal sent only the rows it displayed, but the API replaces all manual ranks. Overriding one tie silently wiped another block's order, and the lot re-decided a qualifier. The API returned 200 and nothing flagged it.

The mobile failure is the embarrassing one. Desktop was green. Only the mobile browser run caught the overflow, after review had already passed the change.

## Technical Details

- 02a H1: `Cột 16 phải có tiêu đề "Mã đơn vị", file đang có "Trạng thái"`. Fixed in 768dbee. An empty or `Trạng thái` header now counts as absent.
- 02d High: override dropped other blocks' manual ranks. Fixed in 7d68fb7, with a payload helper and a 4-player e2e.
- Gate red: `knockout-formats.spec.ts:15 [mobile]`, 263/1/30. Fixed in c03c62d: badge under the name at 640px and below. Rerun 264/0/30.
- Also fixed: future-dated stints refused (422), same-unit transfer refused, fill-units audits each entry, backfill refuses a future `--from-date`, 600 s transaction timeout.
- Migrations 32 to 34 applied to three `_test` DBs. Add-only.
- API 1504 pass, 2 fail (login-limit pair, known gate-DB row, 14/14 on a clean DB).

## What We Tried

- Badge inline in the rank cell: overflowed at 390px. Moved under the name on phones.
- API-side merge of hidden blocks: rejected, because the e2e pins the replace-all contract. The client now sends stored ranks for rows it does not show.

## Root Cause Analysis

1. A listed risk was not a test case until the failing input was in a test.
2. A replace-all endpoint received a partial payload from the UI.
3. We checked layout at desktop width. A new badge in a shared table cell changes column width everywhere.

## Lessons Learned

- Every risk-table row needs a test with the input that breaks it.
- Replace-all APIs need the full state from the client. A partial payload loses data silently.
- Run the mobile project before calling a shared table change green.
- Gate recipe: receipt-upload specs need `STORAGE_DRIVER=local` and a scratch `UPLOAD_LOCAL_DIR`. The gate env's S3 setting turns 26 registration-payment tests red before any browser work.

## Next Steps

- Owner: review `v2/a-int` before merge to main. Decide whether lot-separated places award different `GROUP-n` ranking points (02d M1). Docs note owed either way.
- Owner: review the backfill CSV and choose `--from-date` before any real `--apply`. Apply has only run against `_test`.
- 02a leftovers, not blocking: no ambiguous-pair notice on import (L3); re-confirming a withdrawn entry re-snapshots its unit (L5); unit rename tags every stint holder (L7); spec says 409 for duplicate codes, code returns 422 (L10).
- DB check for AppSetting leftovers was not run. No `psql` on this host.

**Open question**: should lot-decided places award different ranking points? Owner decision.

**Status:** Gated. Awaiting owner review before merge to main.
**Summary:** Group A passes the gate after three review fixes (import compatibility, manual-tiebreak data loss, and a mobile overflow the desktop run missed). Only the known login-limit row is red on the shared gate DB. Merge waits on owner review.
