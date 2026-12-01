# Re-review: P24b fix round (admin payment inbox)

- Worktree: `F:\wtt-wt\p24b`, branch `w4/p24b`. The changes are uncommitted and rebased on main 97a4502. Main has since moved to 2fee68e, a docs-only commit with no admin change.
- Scope: the "Review fixes" section of the implementer report: I1–I3, M1–M8, UI 1–9 and the free-event hiding. I also looked for regressions caused by the rewrite of the code search and the payment actions.
- First round: `code-reviewer-261201-p24b-admin-payment-inbox.md` and `ui-verify-261201-p24b.md`. New findings below use an R prefix so their numbers do not clash with the first round.
- Date: 2026-12-01.

## What I ran and what I only read

**Ran** in `apps/admin` of the worktree:
- `pnpm typecheck`: exit 0. `pnpm lint`: exit 0. `pnpm test`: 204/204.
- The three browser specs, one file at a time with `NODE_ENV=test`:

  | Spec | Result | Time |
  |---|---|---|
  | `registration-payment-inbox` | 6/6 | 26 s |
  | `registration-payment-settings` | 4/4 | 17 s |
  | `online-registrations` | 6/6 | 15 s |
- A node script on the pure functions: the extractor, the fee parser and formatter, `paymentActionsOf` and `approveBlockedReason`, with edge cases the unit tests do not have.
- 16 scratch Playwright probes in 5 files. They live in the scratchpad and edit nothing in the worktree.
  - The mock uses the API's real `normalizePaymentCode` and 409 rules. It can delay a lookup, fail it, return a 401, or abort or time out a POST.
  - Code search: stale data, loading state, Back, the ✕ button, errors, a pasted line, a lowercase code with a dash, the same code twice, pills, and 3 kinds of 401.
  - Free events, and 5 other `ListFilterBar` pages.
  - Fee input: my round-1 recipe, plus paste, a minus sign, letters, Backspace on "1.500", the caret in the middle of the number, and the bulk modal.
  - Stale rows: offline, timeout, 409, a 409 in the decision modal, and a 500 in the decision modal.
  - A filter change on page 2.
  - Buttons: order, gaps at 1440 and 390 px, the S1 sentence decided at click time, and double clicks.
  - The deadline field.
- One check against main (`F:\wtt`, where the admin is identical to the P24b base) to find out where a console warning comes from.

**Not run:**
- the full admin browser suite (the implementer reports 175/175; nothing outside the inbox looked wrong);
- any check against the real API.

**Read only:**
- the full diff;
- TanStack query-core 5.105 (`queryClient.js`, `queryObserver.js`) and the Refine core 5.0.12 QueryClient defaults;
- in the API: the code filter in `registrations-query.service.ts` and the return shapes of `registration-payment.service.ts`;
- `re-login-modal.tsx`, `useApiMutation` and `useConfirmAction`.

## Critical
None.

## Important

### RI1. During a new lookup, the code search acts on the previous search's answer
**Where:** `apps/admin/src/pages/event-hub/registration-code-search.tsx`:
- `:27-36`: the `useQuery` sets no `placeholderData` of its own;
- `:38`: `missed` reads `isSuccess`;
- `:42-46`: the hit effect.

**Cause:**
- Refine 5.0.12 gives every query `placeholderData: keepPreviousData` (core `dist/index.mjs:8259-8268`).
- Each code is a new query key. While it loads, the observer returns the previous key's data with `isSuccess: true`, `isPlaceholderData: true` and `dataUpdatedAt: 0` (`queryObserver.js:344-353`).
- A miss's `null` counts as data (`:418`).
- So keying the query by the code does stop an older answer from overwriting a newer one, which was the old race. It does not stop the screen from acting on the previous answer while the new request is in flight.

**Scenarios** (probe in real Chromium, lookup delayed by 2.5 s):
1. **False miss line.** Search KMT222222, which misses. Then search KMT9Z8Y7X, which exists. 400 ms in, the page shows "Không có đăng ký nào có mã KMT9Z8Y7X." next to the spinner, until the row arrives. On a slow connection at a venue, the operator reads "no registration" for a code that does exist.
2. **Back, then a miss, leaves the wrong content selected.**
   - Search KMT9Z8Y7X. It is found, and the WS pill is selected.
   - Press Back. The MS pill is selected again, the box empties and the table shows its default. All of this is correct.
   - Search KMT333333, which does not exist. Within 600 ms:
     - the URL jumps back to `?subEvent=sub-2`;
     - the table asks twice for `filter[code]=KMT9Z8Y7X`;
     - the WS row is listed;
     - the box shows KMT9Z8Y7X instead of the code the operator typed.
   - After the miss, the operator is left on WS, not MS.
3. **✕, then a search, brings the cleared code back.**
   - Search KMT7F3K9Q (found), then clear it with ✕. The table returns to its default.
   - Search KMT666666. For the whole lookup:
     - the table asks three times for `filter[code]=KMT7F3K9Q`;
     - the box shows KMT7F3K9Q;
     - the old row is listed.
4. **Extra history entries.** Every search after a hit adds a history entry, because `select()` runs again on the stale answer. The history length went 2 → 3 (the hit) → 4 (the next search, a miss).

The hit effect fires again because `handled.current` holds the hit's `dataUpdatedAt`, which differs from 0.

**Fix** (one option):
```ts
const lookup = useQuery({
  queryKey: ['admin-registration-code', eventId, submitted],
  // Refine defaults every query to keepPreviousData; a lookup must never show another code's answer.
  placeholderData: undefined,
  ...
});
```
- I checked the query-core source: the query's own options are spread after the client defaults (`queryClient.js:678-681`), and the observer uses placeholder data only when `options.placeholderData !== undefined`.
- Alternative: add `!lookup.isPlaceholderData` to `missed`, and return early from the hit effect when the data is placeholder data.

**Tests to add** to the inbox spec, with the event-wide lookup delayed by about 1 s:
- After a miss, searching a code that exists never shows a miss line for it before its row appears.
- After a hit, Back, then a search for a missing code: the URL keeps no `subEvent`, and no table request carries the old code.

## Minor

**RM1. A payment filter can stay applied while its select is hidden** (`online-registration-table.tsx:65,74`).
- Scenario (probe): a free event (every fee is 0) with an old refund row.
  1. Pick the status "Từ chối". The column and the payment filter appear.
  2. Pick "Cần hoàn tiền".
  3. Pick the status "Chờ duyệt". The result is empty, so `showPayment` becomes false and the payment select disappears.
  4. The request still sends `filter[payment]=REFUND_NEEDED`. Only "Xóa lọc" gets the operator out.
- This is rare: it needs a fee that was reset after people paid.
- Fix: also show the field while a payment filter is applied, `|| filters.some((f) => 'field' in f && f.field === 'payment' && f.value)`.

**RM2. The extractor takes the first match and ignores token boundaries** (`online-registration-labels.ts:129-132`). Results from the script:

| Pasted text | Extracted | Effect |
|---|---|---|
| `KMT7F3K9Q KMT2B4C6D` | KMT7F3K9Q | The second code is dropped silently. If one transfer pays two registrations, the operator confirms one. The other stays AWAITING, and the sweep cancels it after its deadline although it was paid. |
| `KMTKMT7F3K9Q` | KMTKMT7F3 | A miss, not a false hit. The box now holds the wrong code, so the line has to be pasted again. |
| `CK KMTEVENTS KMT7F3K9Q` | KMTEVENTS | Same as above. |

These inputs behave as intended:
- lowercase, mixed case, and a code glued to words, such as `NGUYENVANAKMT7F3K9QCHUYEN`;
- look-alike characters:
  - The code alphabet has none of 0, 1, I, L, O or U, and neither the client nor the API maps look-alikes, so the two agree.
  - Cyrillic `КМТ…` gives a miss.

Fix (W8 is acceptable):
- Collect the overlapping candidates with `matchAll` on `/(?=(KMT[…]{6}))/gi`, and prefer candidates that are whole tokens.
- When more than one distinct code remains, say so in the result line, for example "Dòng này có 2 mã: KMT7F3K9Q, KMT2B4C6D".
- Add these cases to the unit test.

**RM3. A pasted fee is read 100 times too high when its decimals are not at the very end** (`sub-event-labels.ts:65`).
- Probe with a real clipboard paste:
  - "150,000.00" becomes 15.000.000;
  - "150.000,00 đ" becomes 15.000.000.
- The value shows after blur. It is inside the 50 M cap, so it is saved if the operator does not look.
- The decision never to read "." as a decimal mark is right for typing:
  - Backspace on "1.500" gives 150 (probe).
  - The caret stays put.
  - Only these pastes pay the cost.
- Fix: read "." as a decimal only when an English grouping comma comes before it, and allow a unit after a comma decimal.
  ```ts
  const kept = /,\d{3}/.test(raw) ? raw.replace(/\.\d{1,2}(?=\D*$)/, '') : raw.replace(/,\d{1,2}(?=\D*$)/, '');
  ```
  This gives:
  - "1.50" → 150, so Backspace on "1.500" still gives 150;
  - "150,000.00" → 150000;
  - "150.000,00 đ" → 150000;
  - "1,500,000" → 1500000.

  Add the two pastes to the unit test.

**RM4. The error border stays after typing** (`registration-code-search.tsx:94`).
- After a failed lookup, typing hides "Không tìm được, thử lại", but `status-error` stays until the next search.
- Fix: `status={failed && !dismissed ? 'error' : undefined}`.

**RM5. Test gaps:**
- No spec delays the lookup, so RI1 passes every test. There is also no 401 test and no check of the loading state.
- `registration-payment-settings.browser.mjs:74-80` (the smoke test) does not assert `state.errors`.
- The unit tests do not record the chosen behaviour for several codes, for "KMTKMT…", or for the "150,000.00" and "150.000,00 đ" pastes.

**Notes:**
- The W8 line about `ListFilterBar` cites `list-filter-bar.tsx:58`. The wrong comment is now at `:80`.
- Older code: `/events/create` logs "Instance created by `useForm` is not connected to any Form element". Main logs the same, so it does not come from P24b.

## Verified

| Item | Result |
|---|---|
| 1. I1 fee input | <ul><li>Clear and retype:<ul><li>Ctrl+A then Backspace gives `""` with the caret at 0.</li><li>Typing 200000 gives `"200.000"` with the caret at 7, and 200000 is saved.</li></ul></li><li>Backspace only:<ul><li>Eight Backspaces give 20.000 → 2.000 → 200 → 20 → 2 → "", with the caret at the end each time.</li><li>Retyping saves 200000.</li></ul></li><li>Pasting "150.000,50" through the real clipboard shows 150.000 after blur and saves 150000.</li><li>"-5000", typed over a value or into an empty field, shows as typed. After blur the field is empty, and 0 is saved. "abc" behaves the same. This is the intended "minus or letters give empty"; S5 allows it, and it is visible.</li><li>Backspace on "1.500" gives "150".</li><li>Typing in the middle keeps the caret after the new digit: "1.500.000" becomes "12.500.000" with the caret at 2.</li><li>The bulk modal opens on "0"; clearing and retyping gives "200.000".</li><li>No console errors.</li></ul> |
| 2. I2 stale rows | <ul><li>Offline (abort) and timeout (ERR_TIMED_OUT) each give one toast, "Không kết nối được máy chủ…". The table and the counts each refetch once, and the dialog closes.</li><li>A 409 after another operator rejected the row: the table refetches and the row leaves the PENDING list.</li><li>Decision modal, 409 after the row was approved elsewhere:<ul><li>the modal stays open with the API text;</li><li>the table refetches behind it;</li><li>the row is gone, so "Duyệt" is no longer offered.</li></ul></li><li>A 500 in the modal shows the alert and does not refetch; the fix was only asked for 409.</li><li>The spec covers the stale PAID row and the stale "Duyệt".</li></ul> |
| 3. I3 page 1 | A status change or a payment change on page 2 each sends exactly one request, with `page=1`. No request is wasted. |
| 4. Code search | <ul><li>**Race:** no older answer overwrites a newer one, but see RI1.</li><li>**Loading:** the search button spins during a lookup.</li><li>**Paste:** a pasted line puts KMT7F3K9Q in the box, and the table filter uses the canonical code.</li><li>**"kmt 2b4c-6d":** the regex does not match, so the raw text is sent. The API normalizes it, and the table filters by `hit.payment.code` = KMT2B4C6D.</li><li>**Status filter:** `filter[status]` is dropped (also in the spec).</li><li>**Miss after a hit:** the table filter is cleared and the box keeps the text.</li><li>**Clearing the lines:**<ul><li>typing hides the miss and failure lines;</li><li>a pill pick clears the box and the line, through the epoch key;</li><li>✕ clears the box.</li></ul></li><li>**Repeats and errors:**<ul><li>pressing Enter on the same code sends one more lookup;</li><li>a 500 is retried once (2 requests), then the failure line and the error status show.</li></ul></li><li>**401:**<ul><li>a late 401, while the session is still alive, retries silently and finds the row;</li><li>a lost session opens "Đăng nhập lại để tiếp tục" with no failure line, and signing in resumes the search and finds the row.</li></ul></li><li>**`{ code, subEventId }`:** after Back, the MS table is no longer filtered by the WS code.</li><li>**`SearchInput`:** the new props are optional, and `ListFilterBar` passes none. /players, /users, /contact-messages, /events and /venues still send `q=abc` and keep the text, with no spinner, no error status and no console errors.</li></ul> |
| 5. Actions | <ul><li>**S1 sentence:** decided at click time. The cell still read "Hạn …" because nothing re-rendered it, yet the dialog opened after the deadline carried the sentence.</li><li>**Order:** Duyệt, then the payment button, then Từ chối, on both AWAITING and PAID rows (also in the spec).</li><li>**Gaps:** 8 px / 8 px at 1440; 7–8 px at 390, on one line inside the scrolled table. The refund pair is at least 4 px apart (spec).</li><li>**Double submit:**<ul><li>a double click on the row button opens 1 dialog;</li><li>a double click on OK, with a POST that takes 1.5 s, sends 1 POST.</li></ul></li><li>**Per-row hook:**<ul><li>the app has `StepUpProvider` (`app.tsx:97`), and the fixture now has it too;</li><li>online-registrations passes 6/6;</li><li>no console errors.</li></ul></li><li>**Refetch after success:** `run()` returns `null` only on a failure. The three API endpoints are idempotent and always return `{ data }`, so a success refetches once.</li></ul> |
| 6. Free events | <ul><li>With no fees, there is no column, filter or search.</li><li>An old payment row brings the column and the filter back.</li><li>Setting a fee on the sub-events tab and switching to the inbox in the app shows the search, the column and the filter.</li><li>See RM1.</li></ul> |
| 7. M1 deadline default | <ul><li>The create form opens with 48.</li><li>The edit form for an event with 72 shows 72.</li><li>Neither page logs "Form already set 'initialValues'".</li><li>A cleared field plus "Lưu" gives "Nhập số giờ" and no PATCH.</li><li>With the window off, "Lưu" sends no `paymentDeadlineHours` key and `registrationWindow: null`.</li></ul> |
| 8. Tests | <ul><li>The specs are deterministic: due dates are relative, and each test gets its own browser context.</li><li>Console errors (except "Failed to load resource") and page errors now fail every test except the settings smoke test.</li><li>The unit tests cover the parser, the extractor, `paymentActionsOf`, `approveBlockedReason` and `undoOverdueWarning`.</li><li>See RM5.</li></ul> |
| 9. File size | All 27 changed or new files are under 200 lines. The largest are the inbox spec (169), the bulk modal (155) and `list-filter-bar` (149). |

Every first-round item that was asked for is fixed: I1–I3, M1–M8 and UI 1–9.

## Unresolved questions
1. RM2: should one statement line that holds several codes show every code it found, so the second registration is not left to expire?

**Status:** DONE_WITH_CONCERNS
**Summary:** Every first-round fix holds, in probes and in specs: the fee input, stale rows, page 1, the deadline default, the action buttons and the free-event hiding. The rewritten code search has one regression. Refine's default `keepPreviousData` makes it act on the previous answer while a new lookup runs: it shows a false miss line, and after a hit followed by Back or ✕ it re-applies the old code and leaves the wrong pill selected. The fix is a single option line.
**Verdict:** approve-with-fixes. Fix RI1 before the merge: `placeholderData: undefined` plus a test with a delayed lookup. RM4 is a one-word change worth doing now. RM1–RM3 and RM5 can go to W8.
