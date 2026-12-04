# Code review: P35b admin shared helpers (40aed7d on w8/p35b)

Scope: 82 files (+730/−309). Base: w8/p35a (2689b29 + a39f593). Worktree F:/wtt-wt/p35b.

## Checks run (reviewer)
- Admin typecheck: clean. Admin lint (`eslint src`): clean, exit 0.
- Admin unit: 273/273 pass.
- Admin browser, all 37 specs (`NODE_ENV=test node --test --test-concurrency=1 apps/admin/test/browser/*.browser.mjs`): 276/276 tests pass (23 suites, 37 files, 0 fail / cancelled / skipped, ~15.5 min).
- Client typecheck (`tsc --noEmit`): clean. Shared vitest `lifecycle-from-dates.test.ts`: 6/6.
- `git show --check`: clean. No touched source file over 200 lines.

## Verdict per focus area
1. **List URLs.** I compared every migrated call site with the old code. Params, `filter[...]` keys, arrays joined with commas, blank values skipped, `sort`, `page` and `pageSize` give the same query as before, and URLSearchParams still does the escaping. Only the parameter order changed, and the server reads the query as a map, so order does not matter. Small differences I found are harmless: `registration-code-search` no longer sends an empty `filter[code]`, but `paymentCodeFromText` of non-blank text is never empty. `use-results-event` no longer sends `q=` when the search is empty, which it already avoided with `...(q && {q})`. Provider: if the same field appears twice and the later value is blank, the blank now wins (the old code kept the earlier value). No screen sends a field twice (`operator:` grep), so this is theoretical.
2. **LoadError / StatusTag / AuditReasonField.** I checked all 26 LoadError sites. The copy, `Result status="error"` against an inline `Alert`, the error/warning type, `showIcon`, and the button (size small inline, default on page) are the same. Placement is unchanged, which matches the W3 checklist T2 pattern. StatusTag passes `style` through, and its only change in behaviour is showing the raw value for an unknown status (intended). AuditReasonField keeps the label, `extra`, `required`, `maxLength`, `htmlFor`/`id` and `autoFocus` per dialog. The ranking-delete server error still wins over the hint. The only change: in the draw-entry and tie-break dialogs, a reason made only of spaces now shows "Lý do tối thiểu N ký tự". Submit gating is unchanged in all 5 dialogs.
3. **todayInTimezone.** It has the same body as the old admin `todayInZone` and client `localDay` (`Intl en-CA`, same options), so UTC, DST and invalid input (RangeError) behave identically. The tests cover this. Client bundle: `bracket-derivations` is imported only by server components, and client components already import values from `@kamito/shared`, so the bundle does not change. The dashboard `matchTimeText` now goes through `timeInZone` (vi-VN, same options). That is the same except it parses with `dayjs(iso)`, which gives the same result for the API's `Z` ISO strings.
4. **onError migrations.** Field errors (`form.setFields` for sessions, `userId` for umpire), SEED_TAKEN (inline `setError(text)` with no toast), the fallback copy, `setValue(saved)`, the success toasts, `invalidate: [sessionsKey]` before `onClose`, and warnings (now `warningsOf(data)` in the hook) are all kept. `apiFetch` turns an empty body into `{}`, never `null`, so `!== null` reliably means success. Gains: re-login and retry on 401, and Vietnamese text when signed out. `useStepUp` now needs a `StepUpProvider`; app.tsx wraps every route in one, and the team-entries fixture was fixed. No step-up existed on these three flows before, and none was added.
5. **stored-choice.** Every read and write goes through try/catch. The keys are the same (`kamito.admin.results.status`, `kamito.admin.results.tableId.<eventId>`, the event-picker STORAGE_KEY, LAST_ARTICLE_CATEGORY_KEY), so no saved preference is lost. The only change: saving an empty article category now removes the key instead of storing `''`, which has no visible effect.

## Critical
None.

## Important
None blocking.

## Minor
- M1. **The error paths of the 3 onError migrations have no tests.** No spec covers SEED_TAKEN (entry-seed-cell.tsx:28-36), session field errors (session-form-modal.tsx:68-80) or the umpire `userId` field error (table-umpire-modal.tsx:31-39). officials-assignment covers only the umpire success path. `useApiMutation.onError` itself also has no test, for example for a callback that throws. My equivalence check was by reading the code. Fix: add one browser case each for SEED_TAKEN (inline text, no toast, value kept) and a 422 `errors.code` on the session form.
- M2. **Three hand-built list URLs are left and not listed as exclusions.**
  - `pages/ranking/ranking-rules-save-modal.tsx:57` (`filter[competitorKind]/[drawKind]/[asOf]`, the same shape as the migrated use-ranking-rules-matrix)
  - `resources/imports/import-list.tsx:29` (events picker `page` + `q`)
  - `resources/events/use-event-lifecycle-counts.ts:14` (`q` + `filter[...]`)

  Migrate them, or add them to the "Left, with reason" notes.
- M3. **The AuditReasonField doc overstates.** `serverError` is documented as "shown … until the reason changes" (audit-reason-field.tsx:14), but neither the field nor ranking-points-delete-modal clears it on change (the behaviour is unchanged from before). Fix the comment, or clear `reasonError` in the caller's `onChange`.
- M4. **Each entry row now creates its own mutation.** entry-seed-cell runs `useApiMutation` per row, which adds a `useMutation` observer plus the step-up and Refine `useOnError` hooks. This is negligible at current page sizes. Note it if seed tables grow.
- M5. **Requirement 5 is still open.** The API LIKE escaping for `%` and `_` is deferred with a reason. The lead needs to schedule it, because Prisma `contains` still treats those characters as wildcards.

## Positive
- One encoder with direct tests for reserved characters, diacritics, `%`/`_`, arrays and blanks, and a provider contract test.
- LoadError and StatusTag keep every screen's copy. StatusTag no longer renders a blank tag for an unknown status.
- In `useApiMutation`, onError runs after the toast, and an exception thrown inside it is isolated.

**Status:** DONE
**Verdict:** land as is. M1–M3 are small follow-ups and can land with P35c or later.
