# UI verify — phase 38 public (client) pages

Checker: separate agent (not the author). Kept for 38d.

## Batch 1 — p38a

Worktree `F:/wtt-wt/p38a`, branch `w8/p38a`, HEAD `d972544`, diff `ce62637..HEAD -- apps/client/src`.
Checklist: `plans/261130-0948-match-day-hardening-and-feature-program/ui-consistency-checklist-p38a.md` (hand-written by the page author; reference lines and counts rechecked).
Bound: `apps/client/src` components and app routes, as the checklist names. No calibration run by this checker (dispatcher's job).

### What differs

```
/[locale]/account — registration submit, request failure (TEAM_REGISTRATION_UNSUPPORTED)
  failure copy     the new message is never shown. The API sends this code with status 422 and no `fields`
                   (apps/api/.../visitor-errors.ts:27). The shared runner turns every 422 into validationState()
                   before it looks at errorCopy (apps/client/src/lib/public-auth/auth-action-runner.ts:52-56);
                   with no keys, validationState() returns auth.common.error (auth-form-fields.ts:37).
                   So the visitor sees the general error, not "Nội dung đồng đội không nhận đăng ký trực tuyến…".
                   The other codes that get their own copy (REGISTRATION_CLOSED, REGISTRATION_EXISTS, …) are not 422 and
                   go through errorCopy. The unit test (tests/unit/account-error-copy.test.ts) only checks the dictionary
                   lookup, not this path. How often it shows up: registration-context.service.ts:31 already leaves TEAM
                   sub-events out of the form, so only a stale form or a hand-made request reaches it.
                   Fix: give the code a status other than 422 (as the other domain codes have), or have the runner try errorCopy
                   before the 422 field mapping when `fields` is empty.

en.json account.errors.TEAM_REGISTRATION_UNSUPPORTED
  words            "Team events …". In en, "event" means giải (EVENT_NOT_FOUND "Event not found." = "Không tìm thấy giải đấu";
                   events.title "Events"), and "nội dung" is "competition" (6 uses in en.json: SUB_EVENT_NOT_FOUND,
                   ALREADY_ENTERED, REGISTRATION_EXISTS, PAYMENT_UNAVAILABLE, …). The vi source says "Nội dung đồng đội",
                   so the en should read "Team competitions do not take online registration. …".

vi.json account.errors.TEAM_REGISTRATION_UNSUPPORTED (low; the checklist made this call)
  words            "Vui lòng liên hệ ban tổ chức." The project already words this sentence as "Hãy liên hệ ban tổ chức."
                   (account…noTransfer, vi.json:775; and "hãy liên hệ ban tổ chức" in cancelConfirmReceipt, vi.json:784) — 2 of 2.
                   The en side reuses the existing "Please contact the organizers." word for word. Checklist line 4 chose
                   "Vui lòng" because it is the most common choice in account.errors (4 "Vui lòng" vs 2 "Hãy", all followed by "try again"/"choose").
                   Both are polite. It is the author's call whether to match the sentence that already exists.
```

Nothing else differs. The following match the checklist and the family:
- Tie page: TieLineups markup and classes; h2 "Thứ tự thi đấu" > h3 team > `dl aria-labelledby` with fixed ids (one TieLineups per page, matchNo unique).
- PlayerNames: renders the same as before on the rubbers, line-ups and roster.
- Team roster row markup.
- Schedule team link: `players.module.css .inlineLink`, the same class the 6 other call sites get from SidePlayers. It inherits colour and the `.winner` weight. Focus is `outline-color: currentColor`, as elsewhere. Singles/doubles cells are unchanged. No new CSS.
- The new key sits next to the other domain codes. vi and en both have 22 keys.

### Checklist corrections

- **T2**: the match meta `<dl>` (match-meta-row.tsx:30) has no visible heading. It gets its name from `aria-label={t.match.metaLabel}`, a dictionary string. A recount at `ce62637` finds 11 `<dl>` in client components. 2 have names: match-meta-row (`aria-label`, dictionary string) and tie-lineups (`aria-label`, built string). 9 have none. "Only TieLineups used a built string" is correct. So after this change, line-ups are the only `<dl>` named with `aria-labelledby`. Checklist line 1 records that as agreed, so it is not a deviation. The doc comment in tie-lineups.tsx:10 ("written like MatchMetaRow's `<dl>`") no longer holds for how the list is named.
- **T1**: the 6 call sites that pass `eventSlug` are correct. The list of call sites that did not pass it is incomplete. Besides session-table-schedule and match-score-table, these 4 also call SidePlayers without `eventSlug`: bracket-champion.tsx:28, events/[slug]/page.tsx:68 (overview champion), player-results-table.tsx:41 (opponent) and :42 (partner). The two champion sites are covered by "Out of scope". The player-results table is not mentioned anywhere (see below).
- **T3**: correct at `ce62637` (team-events.spec.ts:38 only). At HEAD the locator has been removed.

### True, but not this task's

- ENTRY_INELIGIBLE is 422 too, so its own copy in account.errors never reaches the visitor through the shared runner either. This predates the phase. Same root cause as the finding above.
- player-results-table.tsx:41-42 shows a SidePlayers opponent/partner without `eventSlug`. If a team side can appear there, its name stays plain text, while the 7 other places that show a team side link it. Not in the checklist; not evaluated whether team sides reach it.
- en.json:669 spells it "organisers"; the rest of en.json writes "organizers". This predates the phase.
- RubberPlayers (tie-rubbers-table.tsx:21) is now a pass-through of PlayerNames, and TieLineups still imports RubberPlayers. Output is the same; this is a code-tidiness note, not something the user sees.

### Not evaluated

- Anything that only rendering shows: wrapping of the longer schedule cell with a team link, print layout of the schedule with links, how the visitor experiences the hover underline. Nothing was rendered.
- How a screen reader announces the line-up `<dl>` now that its name changed from "Thứ tự thi đấu · {team}" to "{team}". The structure is correct (h2 > h3 > dl). The wording was not heard.
- Whether player results can contain a team side (see above).
- Tests were not run (i18n-keys, unit, e2e). Key parity was checked by counting only.
- Stylesheets: no stylesheet from outside the project and no new class. The lineup and inlineLink rules were read in the project.

### Cost (batch 1)

Pages/surfaces compared: 5 (tie page, team page, schedule info, account registration copy, PlayerNames). Project files opened: about 22. Searches: about 18. These are estimates; I did not keep exact counts.

## 38d and whole set

### Batch 2 — p38d

Worktree `F:/wtt-wt/p38d`, branch `w8/p38d`. UI is at `d4846fc`; diff `ce62637..d4846fc -- apps/client/src`.
Checklist: `ui-consistency-checklist-p38d.md` in that worktree. It was written by hand, so its reference lines and counts were rechecked.
Pages: the entries tab `/[locale]/events/[slug]/players/[subEventCode]` (page.tsx passes `rosterLabel`) and the shared `EntryTable`.

#### What differs

Nothing on the page itself. Where the checklist could be checked from code, the page matches it:
- The roster line sits inside the same `<th scope="row" class=nameCol>`, after the team name. The table still has 3 columns.
- It uses `players.module.css .club` with no new CSS. The muted 12 px text on a table-body `th` is the same pairing the team roster table already uses for its captain mark.
- It starts with a `visually-hidden` lead-in (`global.css:112`) using the existing `teams.members` key (vi "Thành viên", en "Members"). No new i18n key.
- Names go through `pickLocalized` and are joined with ", ". The line renders only when `roster` has entries. With the switch off the markup is unchanged.
- The API (`public-entries.query.ts`) reads the roster in one batch and only when the switch is on. Names go through the same `toPlayerName` the other public names use.

#### Checklist corrections

- **T1**: The count of 3 users of `.club` is correct: player-hero (overridden by `.hero .club`), player-identity, and the team roster captain mark. But item 1, line 2 also says it is "the class … the entries tab uses elsewhere for the secondary line". That is wrong. Before this change, neither the entries tab page nor `EntryTable` used `players.module.css` at all. The roster line is the first time the entries tab uses `.club`.
- T2 and T3 are not of this kind (admin settings, and the shared utility class). T3 is correct: `.visually-hidden` is the global utility.

#### True, but not this task's

- The team names in the roster line are plain text, while every other place that shows a public player name links it to the profile where one exists (SidePlayers / PlayerNames). Checklist item 1, line 3 settles this ("the team page carries the profile links"). See the whole-set point below.

#### Not evaluated

- Wrapping of long rosters and overflow at 390 px inside ScrollRegion (checklist item 1, line 6): only rendering shows this.
- Axe (item 1, line 7): not run.
- How a screen reader reads a `th` row header whose name now includes the whole roster. The structure is fine, but every cell in that row is announced with that long header, and I did not listen to it.
- Entries order and search with the accent switch (items 2, 3, 5): API behaviour, results only, no markup.
- Admin `/settings` rows (item 4): admin page, not of this kind (public). Not in this checker's brief.
- Tests not run.

### The whole set — 38a (at d972544) + 38d (at d4846fc)

Public pages of phase 38: 7 surfaces in all. The tie page, team page, schedule info, account registration copy and PlayerNames come from 38a. The entries tab and EntryTable come from 38d.
Of those 7, 5 match, 1 was parked for re-check (the account copy, see the next section), and 1 differs as a set:

```
player names of a team, across the set
  38a  PlayerNames (players/player-names.tsx): "one place for rubbers, line-ups and rosters";
       profile link where public, " / " between names. The team page roster goes through it.
  38d  the entries roster line writes member names by hand (pickLocalized + join(', ')),
       plain text, ", " between names.
```
38d branched from `ce62637`, before PlayerNames existed, so it could not reuse it. After both are merged, the same data (`PublicPlayerName[]`, a team's members) will be written two ways on two public pages. PlayerNames' doc comment ("one place for … rosters") will then not hold.
- Plain text and ", " are agreed in 38d's checklist.
- Separators: " / " means a pair everywhere else, so ", " is reasonable for a list of members.
- What needs deciding at merge: either let PlayerNames take a separator and a no-link option and use it for the roster line, or keep the roster line by hand on purpose and narrow PlayerNames' comment.

Otherwise the set is consistent:
- Team names link to the team page the same way in all public places that show a team side. 38a schedule plus 38d entries make 8 call sites with `eventSlug`. The remaining plain-text sites are the champions (out of scope) and player-results-table (named earlier).
- Lists are named in two ways: 38a line-ups use a heading with `aria-labelledby`, 38d's roster uses a `visually-hidden` lead-in. These are different positions (a `<dl>` with a heading vs a line inside a row header), so they are not one role written two ways.
- The two branches change different files in `apps/client/src`, so they do not conflict there.

## Re-check of 38a fixes

Worktree `F:/wtt-wt/p38a` at `bd558a9`; diff `d972544..bd558a9`.

### First-batch findings

- **Failure copy never shown: fixed.**
  - `failureState` (auth-action-runner.ts:55-59) now uses `spec.ownErrorCopy(code)` for a 422 whose `fields` are missing or empty, and only then falls back to `validationState`.
  - `accountTransport` wires `ownErrorCopy` to `ownAccountErrorMessage`, which returns the code's own copy or undefined, never the generic.
  - Traced from the page:
    - `/[locale]/account/register/[eventSlug]` → `RegistrationForm submitAction={submitRegistrationAction}`.
    - `submitRegistrationAction` → `runAuthAction(formData, { ...accountTransport(...), send: … })`. The spread carries `ownErrorCopy`, and only `send` is overridden.
    - runner line 91 `failureState(response, copy, spec)`. API `registration-submit.service.ts:52` throws `visitorError('TEAM_REGISTRATION_UNSUPPORTED')`, which gives 422, `{ code, message }`, no `fields`.
    - In the action, `mentionsPartner` and `answerErrorsOf` both read only `fields`, so they return false and {}. `result` is returned unchanged.
    - `RegistrationForm` → `AuthFormMessages state={state}`, because neither `partnerError` nor `answersShown` is set.
  - The visitor now sees the new copy. The new unit test (`tests/unit/auth-action-failure-state.test.ts`) covers the no-fields, empty-fields, with-fields and unknown-code cases.
- **en "Team events": fixed.** Now "Team competitions do not take online registration. Please contact the organizers."
- **vi "Vui lòng liên hệ…": fixed.** Now "… Hãy liên hệ ban tổ chức.", the same wording as vi.json:775 and :784.
- **tie-lineups doc comment: fixed.** It now says the `<dl>` is named by its team heading.
- **Checklist T1, T2, T3: corrected** as reported.

### New difference from the fix

```
/[locale]/account/register/[eventSlug] — request failure ENTRY_INELIGIBLE
  failure copy   the new hook also catches ENTRY_INELIGIBLE: 422, with `issues` but no `fields`
                 (visitor-errors.ts:59-61). It is thrown on the visitor path when a non-overridable issue is found
                 (entry-eligibility.service.ts:74 via registration-submit.service.ts:68).
                 The form used to show the general error. It now shows account.errors.ENTRY_INELIGIBLE =
                 "BTC sẽ kiểm tra thêm điều kiện." / "The organizers will check eligibility further."
                 That is the same text as the success notices register.needsReview / flashReview (vi.json:738, :742).
                 So a refused registration now reads as if it went through and is waiting for review.
                 Fix: either reword ENTRY_INELIGIBLE as a refusal (e.g. "VĐV không đủ điều kiện cho nội dung này."),
                 or leave ENTRY_INELIGIBLE out of ownErrorCopy so it keeps showing the general error as before.
```
ENTRY_INELIGIBLE and TEAM_REGISTRATION_UNSUPPORTED are the only account codes with their own copy that the API sends as 422. VALIDATION_FAILED has no copy of its own, so nothing else changes. Other account actions that use `accountTransport` (claims, new profile, receipts, cancel) get the hook too, but they have no other 422 code with its own copy.

### Not evaluated (re-check)

- Tests not run; the new unit test was read, not executed.
- Nothing rendered.

### Cost (batch 2 + whole set + re-check)

Pages/surfaces compared: 2 new (38d) + whole set of 7 + 1 re-checked flow. Project files opened: about 20 more, about 42 in all. Searches: about 14 more, about 32 in all. These are estimates.

## Final re-check

Worktree `F:/wtt-wt/p38a` at `9f115cf`; diff `bd558a9..9f115cf` (3 files).

- **ENTRY_INELIGIBLE message: resolved.** The new 422 handling now applies only to the codes listed in `OWN_COPY_422_CODES = ['TEAM_REGISTRATION_UNSUPPORTED']` (account-error-copy.ts:5-9).
  - ENTRY_INELIGIBLE (422, no `fields`) now gets no message of its own from that handling, so it falls back to `validationState([])`, which gives `auth.common.error`. That is the same general error as before phase 38.
  - TEAM_REGISTRATION_UNSUPPORTED still shows its own message. The registration path traced in the previous section is unchanged: `accountTransport` still wires the handling the same way.
  - A new unit test pins the ENTRY_INELIGIBLE case.
  - Whether to reword ENTRY_INELIGIBLE is parked as an owner question. Until then the visitor sees the general error, which is not misleading.
- **Member names written two ways: accepted as a decision.** The `PlayerNames` comment now names only rubbers, line-ups and the team-page roster table, and says other lists write plain names on purpose. The 38d entries roster line (plain text, ", ") is therefore the agreed exception and not a deviation. This set point is closed.
- Nothing else changed in `apps/client/src`. No new differences.
- Not evaluated: tests were not run (the added test was read only); nothing was rendered.
- Cost of this round: 3 files read in the diff, 3 searches. Running total about 45 files and 35 searches (estimates).
