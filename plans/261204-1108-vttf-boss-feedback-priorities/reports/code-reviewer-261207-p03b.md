# Code review: phase 03b (annual membership + membership-fee QR)

Branch `v3/03b`, range `b3eefea..d016bf2` (7 commits, 69 files, +2118/-52). 03a (`b3eefea` and earlier) is out of scope.
Spec: `phase-03b-annual-membership-and-membership-fee-qr.md`, `decisions.md` D3, dev report `fullstack-developer-261207-p03b.md`, UI checklist `ui-consistency-checklist-p03b.md`.

**Score: 7.5/10.** Clean, small modules, correct lock order, good idempotency and ownership handling, default output unchanged. One money-traceability hole in the merge rule, audit rows that lose the payment facts they replace, and a 200-row bulk that runs ~400 sequential queries inside a default 5 s interactive transaction.

## Scope / what was checked
- Schema + migration `20261207130100_add_memberships`, rollback block, `scripts/rehearse-v3b-rollback.mjs`.
- Shared: `membership.ts`, `membership-settings.ts`, `membership-contract.ts`, `registration-payment.ts` (prefix), `payment-settings.ts`, setting group/registry, public-account contract/views.
- API: `modules/memberships/*`, `public-account/memberships/*`, registrations query/submit/code, player merge + preview, route-tag coverage, visitor errors.
- Admin: `resources/memberships/*`, menu, route, audit labels, merge modal line, registration code search.
- Client: `/account` page, `my-membership-section.tsx`, `membership-code-form.tsx`, `membership-actions.ts`, loaders, tone, i18n.
- Tests changed: `payment-settings.test.ts`, `registration-payment-foundation.e2e-spec.ts`, `permission-coverage.e2e-spec.ts`.

## Lead-decision check (permission)
`phase-03b` "Lead decisions (Session 2)": "Marking uses the existing registration-payment confirm permission; no treasurer role." The registration-payment confirm routes use `@RequirePermission('tournaments', 'update')` (`admin-registration-payments.controller.ts:16-36`). So `tournaments.update` is what the lead decided; the spec body's `players.update` is superseded. In `packages/shared/src/permissions.ts` only ADMIN holds either, so both are ADMIN-only today. API, route guard (`app.tsx`), menu and row buttons all use `tournaments.update` consistently. OK.

## Critical
None.

## High

### H1. Merge silently deletes a PENDING row that holds an issued transfer code (money can arrive for a code that no longer exists)
`apps/api/src/modules/memberships/membership-merge.ts:37-43`. When the same year exists on both profiles:
- source PENDING vs target PAID/WAIVED/PENDING: the source row is **deleted** (`deleteMany ... year in dropped`);
- source PAID/WAIVED vs target PENDING: the target PENDING row is **deleted** (line 40).
PENDING is exactly "visitor took a code, BTC has not seen the money yet". Failure scenario: a visitor owns the duplicate (source) profile, presses "Lấy mã chuyển khoản", transfers 100 000 đ with `KMTHVxxxxxx`. Before the money is matched, BTC merges the duplicate into the main profile, which already has a PENDING (or PAID) row for the year. The source row and its code are deleted. When BTC pastes the bank line into `/memberships`, the search returns nothing. The merge audit `after.memberships` stores only `{moved:[years], dropped:[years]}`, not the code, amount or status, so the code cannot be traced anywhere in the system. Probe result: see "Probes" below.
The dev report says the dropped row and its code are "listed in the audit `memberships.dropped`"; only the year is listed.
Fix (pick one, simplest first):
1. Treat a to-be-dropped row with `paymentCode IS NOT NULL` as a conflict (`MEMBERSHIP_CONFLICT`, message "... có mã chuyển khoản chưa xác nhận năm {year}"). BTC resolves by confirming the payment first (mark PAID on that profile), then the normal "decided beats PENDING" rule applies.
2. Or carry the code: if the surviving row has no code, copy `paymentCode`/`amountVnd` from the dropped one in the same transaction (delete first, then update; `paymentCode` is unique).
3. In every case write the dropped rows in full (`{year, status, paymentCode, amountVnd}`) into the merge audit `before`.
Add an e2e: source PENDING with code + target PAID, merge, then search the code.

## Medium

### M1. Status switches erase payment facts, and the audit never stored them
`apps/api/src/modules/memberships/memberships.service.ts:81-96`; buttons `membership-actions.tsx:29-37`; bulk `memberships.service.ts:50-60`.
- "Miễn phí" is offered on a PAID row (`row.status !== 'WAIVED'`), and bulk WAIVED applies to every selected row, so a PAID row becomes WAIVED with `paidAt = null`, `confirmedById` overwritten. Bulk PAID likewise turns WAIVED rows into PAID. A mixed selection (filter "all", select page, "Miễn phí (n)") silently rewrites rows that were already paid; the result only says `changed: n`.
- The audit cannot restore it: `auditOf` writes `before: { status }` only and `after: { status, playerId, year, amountVnd }`. `paidAt` (which the admin may back-date), `note`, `paymentCode`, `confirmedById` are not in any audit row. The sibling `registration.payment.confirm` audit stores `after: { paidAt, feeVnd, code }` and `unconfirm` stores `before: { paidAt, status }` (`registration-payment.service.ts:45,61`).
Fix: (a) audit `before`/`after` as full snapshots `{status, paidAt, note, paymentCode, amountVnd, confirmedById}`; (b) bulk only changes rows whose current state is NONE/PENDING and reports the rest as `skipped` (or 409 listing them); (c) row buttons: on PAID show only "Hoàn tác" (switch needs an explicit undo first, as the registration flow does with "Hủy xác nhận").

### M2. Bulk of 200 runs ~400 sequential queries inside an interactive transaction with Prisma's default 5 s timeout
`memberships.service.ts:50-60` + `apply()` (one `findUnique` and one `create`/`update` per player), no `timeout` option. Every other long write in the API passes an explicit timeout (`draw-generation.service.ts:113` 30 s, `match-write-runner.ts:45`, `events.service.ts:81`). On a remote DB (2-5 ms RTT) or while some player rows are locked by a merge/approval, 200 players can pass 5 s, and the whole bulk fails with a Prisma "Transaction already closed" 500 after the admin waited. Measured locally: 751 ms for 200 rows (see "Probes"), so the risk is latent and comes from latency plus lock waits, not from local speed.
Fix: `{ timeout: 30_000 }` (cheap), and better: one `findMany({ where: { playerId: { in }, year } })`, one `createMany` for missing rows, one `updateMany` per target status, then `recordMany` (needs the created ids: `createManyAndReturn`).

### M3. Bank-line code search is scoped to the selected year
`memberships-query.service.ts:56` puts `paymentCode` inside `inYear = { year, ... }`. Codes are unique across years. Scenario: a visitor takes a 2026 code on 30/12 and transfers; the bank line arrives on 02/01; the admin page defaults to 2027 and says "Không có hội viên nào có mã KMTHV... trong năm 2027". This is the busiest renewal window. Probe confirms (see below).
Fix: when `filter[code]` resolves to a code, search by `paymentCode` alone (any year) and return that row's year in the response so the UI switches its year select; or at least make the miss text suggest the other years.

### M4. "Đã nhận tiền" always records "now"; a repeat with a different date is a silent no-op
UI never sends `paidAt` (`use-membership-write.ts`, `membership-actions.tsx:26`), and `apply()` treats a repeat PAID as a no-op even when the body carries a different `paidAt`/`note` (200, nothing changes, no hint). Spec step 5/8: "mark paid (date default today)". Confirming last week's bank lines records today. The dev report calls the picker YAGNI; that is a spec deviation the lead should accept or reject. If kept: correcting a date needs Hoàn tác + Đã nhận tiền, so at least return `changed:false` and show "Không có thay đổi" instead of the success toast.

## Low
- **L1. Code extraction has no right boundary, and H, V are in the code alphabet.** `paymentCodeInText('MBVCB.1 KMTHV7F3K9Q NGUYEN')` returns `KMTHV7F3K`, a bogus registration code, so pasting a membership bank line into the registration inbox search searches for a code that does not exist. `membershipCodeInText('KMTHV2345NGUYENVANA')` (a registration code glued to a name, common in bank memos) returns `KMTHV2345NG`. Also the "lengths never collide" invariant breaks if ops ever sets `payment.memoPrefix` to `<old prefix>HV` (registration `KMTHV`+6 = membership `KMT`+`HV`+6). Fix: in `paymentCodeInText`, skip a match followed by more alphabet characters when it starts with `{prefix}HV` (or try the membership pattern first and drop it), and refuse memo prefixes ending in `HV` in `MEMO_PREFIX_PATTERN`.
- **L2. `paidAtOf` accepts tomorrow after 12:00 Vietnam time.** `memberships.service.ts:17-23` compares noon of the typed day to `now + 24h`; the message says "không được ở tương lai". The unit test passes only because it fixes `now` at 10:00 VN. The `+07:00` is hard-coded while the visitor year uses `event.defaultTimezone`. Fix: compare the day string with today's date in the zone.
- **L3. `filter[status]=NONE` + a valid `filter[code]` ignores the code** (`memberships-query.service.ts:63`): returns every NONE player. Should be empty (a NONE player holds no code).
- **L4. Settings reads not folded.** `requestCode` does `inputs()` (2 `get` + payment context) and then a serial `get` for the prefix (`account-memberships.service.ts:58-59`); `MembershipsQueryService.list` 2 `get`; `RegistrationsQueryService.list` now adds one uncached `get` per list request. Use `settings.getMany([...])`.
- **L5. Rollback note incomplete.** After rollback the old admin search only normalizes `KMT` codes, so registrations issued under another prefix (e.g. VTTF) are no longer found by code. Add that line to the rollback comment and the runbook.
- **L6. Rehearsal coverage.** `rehearse-v3b-rollback.mjs` proves 4 rejections; not `Membership_amount_check`, `Membership_confirmed_check` (PAID/WAIVED without `confirmedById`), or PENDING with `paidAt`. All 5 CHECKs are NULL-safe as written (only `note` is nullable among the inputs, and that branch is wrapped in `coalesce`); `note` max 500 is app-only.
- **L7. Test gaps.** The merge e2e never exercises "source decided beats target PENDING" (target `undo` on a missing row is a no-op, so YEAR+2 has no target row) or PENDING-vs-PENDING; no client test for the section; no admin label test for `membershipYearOptions`/`codeMissText`/`paymentCodeFromText` with a non-default prefix.

## Edge cases checked and found OK
- Code issuance: Player FOR SHARE then APPROVED claims FOR SHARE (same order as merge and registration approval, so no deadlock with claim approve/revoke); the concurrent first-request race loses on `(playerId, year)` and the single retry re-reads the winner's code. The e2e proves two parallel POSTs return the same code. Fee 0 gives 409 `PAYMENT_NOT_REQUIRED` with no row; no bank gives 409 `PAYMENT_UNAVAILABLE` with no row; decided row gives 409; an existing code is returned even after the fee changes (snapshot kept).
- VietQR: `buildMembershipView` uses the row snapshot once a code exists and encodes `amountVnd` + code (`5406100000`, code asserted). A PENDING row without a code (admin undo) follows the current fee, and `requestCode` updates the snapshot. Correct.
- Ownership: `ownedPlayerIds` (APPROVED only) inside the tx after the claim lock; revoked, merged and inactive all give 404 with the same body; ParseUUIDPipe gives 400; limiter runs before any DB work; GET and POST are `no-store`; the view holds only the player brief (name/club), amounts, code and bank data from settings.
- Admin idempotency: repeat status gives 200 with no audit (concurrency 3x PAID gives 1 audit). Bulk is one tx, ids deduped, players locked by id order in one statement, an unknown id gives 404 with nothing written, 201 ids gives 422.
- Prefix: default `KMT` output identical; `normalizePaymentCode` keeps its strict behaviour; stored-shape and in-text fallbacks are server-side, so old `KMT` codes are found after the switch to `VTTF` (e2e).
- Merge lock order: sub-events, players FOR UPDATE, account links, then membership rows inside the same transaction as 03a's `moveIdentity`. Membership writers take the Player lock first, so they serialize with merges. `MEMBERSHIP_CONFLICT` is delivered as `409 MERGE_CONFLICT` with `issues[].code`, the same shape as `IDENTITY_CONFLICT`.
- Migration: additive (new enum + table + FK RESTRICT; no player hard-delete path exists, so RESTRICT cannot 500). Rollback order (table, type, settings, migration row) is correct.
- Changed expectations: the payments group really gains `payment.memoPrefix` (spec), and two new handlers sit behind SsrInternalGuard + PublicSessionGuard. These are real changes, not masked regressions. `payments` stays the last group.
- Rules: every changed code file is under 200 lines (largest touched: `registration-payment-foundation.e2e-spec.ts` 193), kebab-case, no code deleted (helpers extended with defaulted params).

## UI findings (checked by hand against the checklist and siblings: registration payment actions, player-claim list, account registration card)
- **U1 (M).** Row confirm dialogs do not repeat the transfer code, and a NONE row's "Đã nhận tiền" dialog shows no amount although the row will snapshot the current fee (`membership-actions.tsx:26-27`). The sibling (`registration-payment-actions.tsx:39`) shows amount + code so a wrong row is caught. Add `(mã X)` when `paymentCode` is set and pass the current fee (the list could return `feeVnd`).
- **U2 (L).** A bulk waive does not clear the selection: the modal's `onDone` is `refresh` only (`membership-list.tsx:95`). The checklist says the selection is cleared after success; bulk PAID does clear it.
- **U3 (L).** A failed write does not refetch. The sibling refetches on failure because the row may be stale (`registration-payment-actions.tsx:31-32`).
- **U4 (L).** Status words differ between the two apps: admin "Chờ đóng"/"Miễn" and client "Chờ xác nhận"/"Được miễn". The admin page hint says "Chờ đóng = người dùng đã lấy mã", but an admin undo also gives PENDING without a code, and then the visitor sees "Chờ xác nhận" although nothing was sent. Suggest: client PENDING without a code shows "Chưa đóng", and the hint mentions undo.
- **U5 (L).** The client error `PAYMENT_UNAVAILABLE` reuses the registration copy "Chưa thể nhận lệ phí cho nội dung này", which is competition wording, in the membership card. Add a membership-specific message, or make the wording generic.
- **U6 (L).** The client "Đã đóng hội phí lúc {time}" uses `formatMatchTime` (date + time). A day typed by an admin is stored as noon, so it reads "12:00". Show the date only.
- **U7 (L).** Status NONE with a fee set but no bank account: the card shows the amount with no button and no explanation. `noTransfer` only appears when a code exists. Show `noTransfer` whenever `!canRequestCode && !transfer` and the year is unpaid.
- **U8 (L).** When the fee is 0 (default, feature unused), a transient memberships API failure still renders the section with "Không tải được phần hội viên" for every visitor. Consider hiding the section on failure when no section would otherwise show (unknown), or accept it.
- **OK.** Holder (`List`, `useTable` syncWithLocation, page size, scroll), year select (current -2..+2) resets to page 1, `ListFilterBar` q + status, code search via `SearchInput`, `StatusTag` colours (green/blue/gold/default), `formatVnd`, waive modal (required TextArea, maxLength 500, error inside as Alert, `toastErrors:false`), bulk bar (count, 200 cap disables buttons, limit text), menu item in the players group with the same gate as the route, 4 audit labels, merge modal "Hội viên năm" line. Client: section markup identical to the sibling sections, placed after "VĐV của tôi", shared `StatusPill`, `TransferDetails`/`PaymentQr` reused, form `btn-outline` + `styles.button`, errors stay in the card (`AuthFormMessages`), vi/en key sets identical (checked by script), and the layout relies only on existing grid/wrap classes, so it works at 390 and 1440 by CSS reading.
- Not used: the `ui-consistency:verifying` skill is not callable from this agent, so the check was done by hand.

## Probes
A scratch e2e spec (in the scratchpad, not committed) ran against the worktree's API on the `_test` DB, then cleaned up: no probe players, membership rows or setting rows were left behind.
- `paymentCodeInText('MBVCB.1 KMTHV7F3K9Q NGUYEN')` returned `KMTHV7F3K`, and `membershipCodeInText('KMTHV2345NGUYENVANA')` returned `KMTHV2345NG` (L1).
- Bulk PAID of 200 new players: 200 OK in 751 ms. Bulk WAIVED of the same 200: 200 OK in 733 ms, with `{changed:200}`. These are local DB times, about 1.9 ms per query, so roughly 2.5 to 3 s at a 5 ms round trip before any lock wait (M2).
- The bulk waive over PAID left `status=WAIVED paidAt=null`. Its audit row has `before={"status":"PAID"}` and `after={year,status,playerId,amountVnd}`, with no paidAt (M1).
- Merge test: target PAID and source PENDING with code `KMTHVPRB234`. The merge returned 200. Afterwards 0 rows hold the code, the admin code search finds 0 rows, the merge audit holds `memberships={"moved":[],"dropped":[2041]}`, and the code appears nowhere in the audit (H1).
- A code issued for year 2040 and searched with year 2041 returned `total=0` (M3).
- `paidAt` = tomorrow in VN time (2026-12-08), sent at about 16:00 VN, returned 200 (L2).

## Tests run
- Env: p36a `test.env` (process-only), `db:print-target` = `kamito_tt_w1p36a_test`, `prisma migrate status` = up to date (39 migrations).
- `pnpm turbo run lint typecheck test --filter '...[main]' --continue --env-mode=loose`: 23 of 24 tasks green. Lint and typecheck were green in every package. Test results:
  - shared 399/399, competition-engine 476/476 (the timing tests passed this run), ranking-engine 43/43, client 76 files / 433 tests, worker 24 files / 152 tests, admin 296 pass / 0 fail.
  - API: 275 files passed, 1 failed, 1 skipped (1661 tests passed). The one red is the known pre-existing `session-lifecycle` "never leaves zero active admins when two admins demote each other at once".
  - The API task includes every e2e spec, so the targeted list is covered in it: `memberships`, `memberships-prefix-and-merge`, `public-account-memberships`, `registration-payment*`, `admin-registration-payments*`, `player-merge*`, `cache-tags-coverage`, `permission-coverage`. All were green.
- The 4-test scratch probe above passed.
- Not run: browser suites (out of scope by instruction).

## Recommended actions (priority order)
1. H1: block or carry PENDING rows with a code in a merge; audit dropped rows in full; add the e2e.
2. M1: full before/after audit snapshots; bulk skips decided rows; no direct PAID to WAIVED switch from the row buttons.
3. M2: explicit tx timeout and set-based bulk writes.
4. M3: code search ignores year.
5. M4 + U1: lead decides on the date picker; confirm dialogs show amount + code; tell the admin when a repeat changed nothing.
6. Lows as convenient (L1 boundary/prefix guard, L2 day compare, L3, L4 getMany, L5 rollback note, U2-U8).

## Unresolved questions
- M4: does the lead accept "paid = now, no date picker" for v1 (dev deviation), given that bank statements are often reconciled days later?
- H1: which merge rule does the lead want for a PENDING row with a code: conflict (BTC confirms first) or carry the code to the kept profile?
- M1: should a PAID row be switchable to WAIVED directly (current) or only after "Hoàn tác"?

## Re-review (fix round 1)

Range `5bfd054..5d630cf` (1 fix commit, 31 files, +517/-146). `5bfd054` is the merge of v3/03a `bb40795`: it merged cleanly (`git show --cc` has no resolved hunks), and the only differences from 03a in the player-merge files are this phase's own membership lines. No import or merge file was changed by the merge resolution.

**Score: 8/10.** Every earlier finding is fixed or explicitly accepted. Nothing is dropped silently any more, and the audit trail is complete. Two new Medium items remain, both small to fix. The first is the lead's dead-end question: the merge guard has no honest exit for an unpaid code. The second is that the bulk bar writes the wrong year during a code search.

### Earlier findings
| # | Verdict | Evidence |
|---|---|---|
| H1 | Fixed | `planMembershipMerge` turns a row that would be dropped while holding a code into a conflict on either side (`side: source/target`). The merge audit stores moved and dropped rows in full (year, status, code, paidAt, amount, note, side). Preview and merge share one plan. e2e plus probe: 409 with the code still present. Residual dead end: see M5. |
| M1 | Fixed | A switch from a decided status gives 409 `MEMBERSHIP_DECIDED` (e2e). Bulk counts these rows as `skipped`, and the admin sees "bỏ qua n VĐV ...". Row buttons on PAID/WAIVED show only "Hoàn tác". Audit before/after are full snapshots. |
| M2 | Fixed | Bulk `{maxWait: 10s, timeout: 30s}`, existing rows prefetched with one `findMany`. Writes are still one per row, which is fine at 30 s. |
| M3 | Fixed in the API, not finished in the UI | A code search ignores the year and answers `year` = the row's year, and the list has a "Năm" column. The UI keeps using the selected year for the bulk bar and the miss text: see M6. |
| M4 / L2 | Fixed | Paid modal: DatePicker defaults to today, later days are disabled, and there is no `+07:00`. The server compares `YYYY-MM-DD` with today in `tournament.defaultTimezone` (strict regex, so the string compare is safe) and stores noon UTC. A repeat with a different day gives 409 (e2e). Probe: `2026-12-08` sent on 07/12 gives 422. |
| L1 | Fixed, with a small recall regression (L8) | Right boundary on both matchers. `payment.memoPrefix` cannot end in "HV". |
| L3, L4, L6 | Fixed | NONE plus a code returns an empty list. `getMany` is used in all three services; the registrations list keeps one read (accepted). The rehearsal also covers 4 more CHECKs. |
| L5 | Accepted | The rollback note is in the rehearsal script header. Copy it into the runbook when the docs pass happens. |
| L7 | Mostly fixed | e2e for decided beats a target PENDING without a code, PENDING vs PENDING, and both sides blocked by a code. There is still no client test for the section. |
| U1-U7 | Fixed | Dialogs show code and amount (NONE uses `feeVnd`). Waive clears the selection. A failed write refetches. Words are aligned, and a PENDING row without a code reads "Chưa đóng" to the visitor (e2e). There is membership-specific `PAYMENT_UNAVAILABLE` copy (vi and en keys match). The date shows without a time. `noTransfer` shows when the fee is above 0 and there is neither a transfer nor a button. |
| U8 | Acceptable | The section is hidden on a load failure, and `page.tsx:57` logs it. Trade-off: during an API blip a visitor who is about to pay does not see their QR, and nothing on the page says why. That is acceptable for v1 because a reload fixes it. |

**L1 test edit (`KMTKMT7F3K9Q`).** `KMTKMT7F3K9Q` now gives `KMT7F3K9Q` instead of `KMTKMT7F3`. This is the correct parse: the real code is the last 9 characters, and the old answer was a code that does not exist. For this input it is not a regression. The real regression is a code glued to text after it (L8).

**Year boundary (lead question).** It is safe. A row's year is always explicit: the year select, or `row.year` for the row buttons. Nothing derives the membership year from `paidAt` (`membershipYearOf` reads only event start dates). Noon UTC displays on the typed calendar day in any zone from UTC-11 to UTC+11: admin `dayjs` in the browser, and the client `formatInstantDate` in Asia/Ho_Chi_Minh, where it reads 19:00. Probe: `2025-12-31` was stored as `2025-12-31T12:00:00Z`, which is 19:00 on 31/12/2025 in VN. The repeat-day check runs both sides through the same zone. The only wrong-year path is M6, and it does not come from the date.

### New findings

#### M5. Merge dead end: a code that was never paid blocks the merge for good, and the only way out is recording a false payment
`membership-merge.ts:36-44`. `undo` on a PENDING row is a no-op ("same"), and no admin route clears `paymentCode` (grep: the only writer is `requestCode`). Probe on the `_test` DB, same year on both profiles:
- **A.** Both profiles hold a PENDING row with a code. The merge gives 409. Undo on the source gives 200, but the row is unchanged and the code is kept. Marking the source PAID gives 409 (`target`). Undoing it brings back the PENDING row with its code, and the merge still gives 409. Marking both PAID gives 409 (`both`). There is no way out.
- **B.** The target is PAID (cash), and the source holds a PENDING code the visitor never paid. The merge gives 409. Undo on the source is a no-op, so the merge still gives 409. Reversing the merge direction does not help (`target` conflict). The only exit is to mark the source PAID (a false record) and then undo the real PAID on the target.
- **D.** The target is PENDING without a code (after an admin undo), and the source is PENDING with a code. The merge gives 409, although keeping the coded row and dropping the empty one would lose nothing.

Case B is a normal 03a flow: a visitor claims the duplicate profile, presses "Lấy mã", never transfers, and BTC merges. The conflict message also says "xác nhận hoặc hoàn tác", but no "Hoàn tác" button is shown on PENDING rows and the API ignores an undo there.

Minimal fix:
1. `undo` on a PENDING row that holds a code cancels the code: `paymentCode = null`, status stays PENDING. Use the existing `membership.undo` audit, whose `before` already stores the code and amount. Show "Hoàn tác" (or "Hủy mã") on PENDING rows with a code. The confirm text names the code and says "chỉ hủy khi chắc chắn chưa nhận tiền với mã này". The visitor then reads "Chưa đóng" and can ask for a new code.
2. Optional and cheap: when both rows are PENDING and only one holds a code, keep the coded row and drop the other (case D).
3. e2e: case B, then undo the source code, then the merge returns 200 and the dropped-row audit holds the code.

#### M6. Bulk during a code search writes the selected year, not the matched row's year
`membership-list.tsx:76` passes `year` from the year filter to `MembershipBulkBar`. A code search now returns a row from another year and shows it in the "Năm" column. Probe: with the list year 2043 and the code row in 2042, a bulk PAID for that player returned `changed:1` and created **2043 PAID** next to the untouched `2042 PENDING KMT...`. This is exactly the renewal-window case M3 was about (a bank line from last year read in January). The confirm title does say "năm 2043", but the table shows 2042. The same applies to `codeMissText(code, year)`: it says "trong năm {year}" for a search that covered every year.
Fix (pick one): when `code` is set, (a) use the response `year` (`tableQuery.data?.year`) for the bulk bar and drop "trong năm" from the miss text, or (b) hide the bulk bar during a code search, since the row buttons already use `row.year`.

#### Low
- **L8. The right boundary also drops a registration code glued to text that follows it.** `paymentCodeInText('KMT7F3K9Qchuyen tien')` and `'KMT7F3K9QNGUYENVANA'` now return `null`; before this round they returned the right code. Separators (`space . -`) still work. Recovery is manual: the admin trims the line. If the lead wants the recall back, refuse only a match that is a membership code at the same index, i.e. drop the boundary in `paymentCodeInText` and return null when `membershipCodeInText` matches there. Otherwise accept this as the cost of L1.
- **L9. The paid modal's "today" is computed once, when the list mounts** (`useState(() => dayjs())`; it resets only `afterClose`). If the page stays open past midnight, the first modal opens on yesterday's date. Fix: set the day when the target opens (`useEffect` on `target`).
- **L10. The paid day has no lower bound.** `1900-01-01` on a 2043 row returns 200. Optional: refuse days before 1 January of `year - 1`.
- **L11. Copy and comments.** The client vi text "Đã đóng hội phí lúc {date}" should read "ngày" now that only the date shows. The `membership-contract.ts:11` comment still says "calendar day in Vietnam time".

### Probes (scratch spec in the scratchpad, `_test` DB, cleaned up: 0 probe rows left)
The matcher outputs listed under L8. Merge cases A, B and D as listed under M5. The bulk wrong year under M6. Year boundary, a future day (422) and 1900-01-01 (200).

### Tests run (p36a `test.env`, `db:print-target` = `kamito_tt_w1p36a_test`)
- Targeted API run, 13 files and 88 tests, all green: `memberships`, `memberships-prefix-and-merge`, `public-account-memberships`, `player-merge`, `player-merge-account-links`, `player-merge-concurrency`, `registration-payment-foundation`, `public-account-registration-payments`, `admin-registration-payments`, `admin-registration-payment-filters`, `permission-coverage`, `cache-tags-coverage`, and the unit `memberships.service.test.ts`. The single `INTERNAL_ERROR` log comes from the deliberate broken-receipt case in `admin-registration-payment-filters:116`.
- `turbo lint typecheck test` for shared, admin and client: 11 of 11 tasks green (shared 401 tests, client 433, admin node tests all pass). API lint and typecheck green.
- Full suite not run: nothing suspicious. No browser suites were run, per instruction.

### Recommended actions
1. M5: undo cancels the code on a PENDING row with a code, plus the button and the e2e; optionally keep the coded row in a PENDING vs PENDING merge.
2. M6: use the response year (or hide the bulk bar) during a code search, and fix the miss text.
3. L8: lead decision. L9-L11 when convenient.

### Unresolved questions
- M5: should cancelling a code reuse "Hoàn tác" or be a separate "Hủy mã" action with its own audit action name?
- L8: is a code glued to the text after it common enough in VTTF's real bank lines to need the narrower rule?
