# Code review — P21 player-in-event console + QR check-in (worktree F:\wtt-wt\p21, w3/p21, uncommitted on 193f037)

Score: **8/10**. No Critical issues. Two Important correctness/print bugs, both small fixes.

## Scope
- API: `apps/api/src/modules/event-players/**` (6 files, 251 LOC), `entries.service.ts`/`entry-errors.ts` copy, `route-tag-coverage.ts`, `app.module.ts`
- DB: `20261201100000_add_event_check_ins/migration.sql`, `players-and-entries.prisma`, `tournament-event.prisma`
- Admin: `player-in-event-{drawer,rows}.tsx`, `use-player-in-event.ts`, `player-check-in-tag.tsx`, `match-sheet-qr.tsx`, `event-hub-actions.tsx`, `draw-entry-action-modal.tsx`, `match-sheets-print-page.tsx`, audit label
- Tests: `admin-event-players.e2e-spec.ts`, `player-in-event-console.browser.mjs`

## Verification run
- DB target printed first: `localhost:5433/kamito_tt_w1p21_test`, Redis db 3. `prisma migrate status`: 26 migrations, up to date.
- `api typecheck`, `api lint`, `admin typecheck`, `admin lint`: clean.
- vitest `admin-event-players` + `permission-coverage` + `cache-tags-coverage` + `entries`: 4 files, 39/39 passed.
- Browser `player-in-event-console.browser.mjs`: 11/11 passed (390 + 1440 + print).
- Probes I ran (scratch scripts, writes rolled back, files deleted):
  - Prisma SQL for `contains` and `upsert`;
  - print fit of a best-of-7 sheet, with and without the QR.
- All files are under 200 lines. Max is `match-sheets-print-page.tsx` at 173.

## Critical
None.

## Important

**I1. `openMatches` lists DRAFT-draw, voided and BYE matches** (`event-player-overview.query.ts:64-68`)
- The filter is only `eventId + status in (SCHEDULED, LIVE) + side in entryIds`.
- Draft draws persist Match rows when they are generated (`draw-persistence.service.ts:77-98`). Group matches get both sides at generation, so `ready` is true.
- Group withdrawal voids matches but leaves them SCHEDULED (`group-withdrawal.service.ts:68`).
- The results list uses a stricter base (`match-query.service.ts:80`: `isVoided:false, draw.status:'PUBLISHED', NOT_BYE`).
- Failure 1: a player in a draft group draw (the e2e WD setup) shows "Trận chưa đấu" rows with a **"Xử thua WO"** button. The button opens the score drawer, and the write is then refused by `match-lock.ts:18` (`notPublished`).
- Failure 2: right after "Rút khỏi bảng" the console still lists the voided group matches as open (SCHEDULED tag, no button). This misleads the desk at exactly the moment it acts.
- The e2e uses `.find(m => m.subEventCode === 'MS')`, so this is not caught.
- Fix: `where: { eventId, isVoided: false, draw: { status: 'PUBLISHED' }, status: { in: [...] }, AND: [NOT_BYE, { OR: [...] }] }`. Export `NOT_BYE` or the base from match-query. Add an e2e assertion that WD (draft) matches are absent and that a voided match disappears.

**I2. The sheet QR pushes best-of-7 sheets further past their fixed box, and `overflow:hidden` clips the signature line** (`match-sheets-print-page.tsx:62-70`, css `.matchSheet { height: calc(...)/2; overflow: hidden }`)
- Measured in print media at A4 with the current CSS, singles or doubles, best-of-7:
  - without the QR: scrollHeight 521 vs clientHeight 510 (already 11 px over before P21);
  - with the QR: 539 vs 510.
- So the QR adds 18 px (about 5 mm). About 7.7 mm is clipped, and that is the referee signature row (`.sheetSignature`, 12 mm, aligned to the bottom).
- Best-of-5 fits exactly (510/510), so the browser test (best-of 5 and 3 only) passes.
- Finals and knockout rounds are commonly best-of-7.
- Fix (no added height): make `.matchSheet` `position:relative` and absolutely position the QR in the top-right padding area, beside h2 + dl. h2 + dl are about 25 mm tall vs 17 mm for the QR. Or place the QR in the h2 row.
- Add a best-of-7 sheet to the browser fit assertion. Fixing the pre-existing 11 px overflow can be a follow-up: shrink `--sheet-cell-height` for bestOf ≥ 7, or drop the note margin.

## Minor

**M1. Check-in upsert race between two desks** (`event-check-in.service.ts:20-23`)
- Verified: Prisma 7.10 `upsert` with `update: {}` is not native. It runs SELECT then INSERT.
- Two desks tapping the same player within the same few ms both see no row and both INSERT. The loser gets P2002, which `db-error-map.ts:61` turns into 409 "Dữ liệu này đã tồn tại". Desk B sees an error toast although the player is checked in. No corruption, and a retry is fine.
- A double tap on one client is already blocked by `loading={checkIn.busy}`.
- Also: `before` (line 21) repeats the SELECT that the upsert does itself, and a no-op (present→present, absent→absent) still writes an audit row.
- Fix that removes all three issues:

```ts
const changed = present
  ? (await tx.eventCheckIn.createMany({ data: [{ eventId, playerId, checkedInById: actorId }], skipDuplicates: true })).count
  : (await tx.eventCheckIn.deleteMany({ where: { eventId, playerId } })).count;
if (changed) await this.audit.record({ ..., before: { present: !present, playerId }, after: { present, playerId } }, tx);
```

**M2. Drawer body is padded twice** (`player-in-event-drawer.tsx:84-85`)
- antd's `Drawer` body already pads `paddingLG`, and the inner `Flex` adds `token.paddingLG` again. The 390 px screenshot shows content starting at x=48, leaving about 294 px of width.
- The reference `match-score-drawer.tsx:91` sets `styles={{ body: { padding: 0 } }}` (checklist §E "holder").
- Fix: add `styles={{ body: { padding: 0 } }}` to the Drawer.

**M3. Bracket cell mode still allows "Thay VĐV" from the console** (implementer concern 5; `player-in-event-drawer.tsx:44-49`, `draw-entry-action-modal.tsx:46,112-121`)
- `positions: []` means `taken` is empty, so the replacement list includes entries already placed in the bracket.
- Judgement: low risk.
  - The server dry-run rejects `alreadyInDraw` (`draw-replace-entry.ts:26`). The modal then shows `blockedText` and OK stays disabled (`!result?.allowed`).
  - Replacing with a not-yet-placed entry is a valid, server-validated action.
  - Only `tournaments.update` holders see the button.
- The cost is confusing options and a wasted dry-run.
- Suggest an `operations?: ('replace'|'withdraw')[]` prop, or hiding the radio when the caller passes no positions. Do not fetch the bracket.

**M4. LIKE wildcards are not escaped** (`event-player-search.query.ts:23`)
- Verified: `contains` emits `LIKE ('%' || $1 || '%')` with `%`/`_` passed through. `q="%%"` returns the first 20 players of the event.
- The query is parameterised, so this is not an injection. It stays within the event and is capped at 20.
- The same pattern is used in players/pairs/entries/claims/match queries. Fix codebase-wide later with a shared `escapeLike`, not here.

**M5. Search box shows a raw UUID** (`player-in-event-drawer.tsx:72,90`)
- `value={state.playerId}` shows the raw UUID until the overview loads. For a `?player=` that gets a 404 (not in this event) it shows it permanently, because the fallback option is only added from `data`.
- Fix: `value={data ? data.player.id : undefined}`, or a label placeholder.

**M6. Duplicate permission hook** (`event-hub-actions.tsx:29`)
- `useCan(matches.list)` duplicates `event-hub-page.tsx`'s `canListMatches`. It is cached, so there is no extra request. Could be passed as a prop for consistency. Cosmetic.

**M7. QR density** (`match-sheet-qr.tsx`)
- With a real https origin plus two UUIDs (about 117 chars) at `errorLevel="M"`, the code is version 7 (45 modules). At 64 px (about 16.4 mm printed) each module is about 0.36 mm.
- That is readable by modern phones on laser print, but marginal on a worn inkjet.
- If I2 moves the QR into the padding area, use 80–96 px or `errorLevel="L"` (version 6, 41 modules).
- The quiet zone (padding 0, no border) relies on the surrounding 4 mm gaps, which is enough.

**M8. The QR uses `window.location.origin`**
- This is correct for the production admin host (the router has no basename, `app.tsx:148`).
- But a desk printing from `localhost` or a LAN IP prints a QR that phones cannot open. Worth one line in the deployment/match-day doc.
- The login round-trip keeps `?event&match` via `safeRedirect(to)`.

## Checks that passed (verified, not assumed)
- **Migration**
  - The SQL matches the schema exactly: composite PK `(eventId, playerId)` gives one row per event, FKs are CASCADE/CASCADE, `checkedInAt TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`, `checkedInById` is a plain TEXT.
  - It is additive only. On a populated database, ADD FK on the new empty table takes a brief SHARE ROW EXCLUSIVE lock on Event/Player, so deploy outside match hours as the phase says.
  - The timestamp sorts after `20261129120000`. Neither p17 nor p18 adds a migration.
  - The `playerId` index is justified: the PK leads with eventId, and Player-delete cascades and per-player lookups need it.
  - Cascades: deleting an event drops its check-ins. Deleting a player drops theirs, but that is rare because Competitor is Restrict.
- **Authz / IDOR**
  - Search and overview are `matches.list`; check-in is `matches.update`.
  - Overview and check-in both scope via `entriesOfPlayerWhere(eventId, playerId)`. Check-in re-checks inside the tx, and a foreign or unknown player gives 404 `PLAYER_NOT_IN_EVENT` with the same code for "does not exist", so there is no enumeration.
  - No PII beyond name/club.
  - `permission-coverage` is automatic and passes. `cache-tags-coverage` passes with the new `none(...)` rule.
- **DTOs**: `q` is trimmed, 2–100 chars, and an array `q` gives 422. `present` is a strict boolean, and `'yes'` gives 422 (covered).
- **Audit**: written in the same tx as the write.
- **Response shape**: matches the spec.
- **Query count**: overview is 7 statements (player, entries, 4 parallel, user), and check-in adds about 4 in the tx. No N+1.
- **Pair partners**: covered via `pairsAsA/B`.
- **Withdrawn entries**: included in search and overview by design.
- **`inPublishedDraw`**: mirrors `entriesInLockedDraw`.
- **UI gates**
  - "Rút"/slot actions are gated by `tournaments.update`, which matches the API (`admin-entries.controller.ts:49`, `admin-draws.controller.ts:112`).
  - The operator sees "Có mặt" and no withdraw buttons (browser test).
  - The check-in button sends an explicit target state, not a toggle, so a stale view is idempotent.
- **`DrawEntryActionModal`**
  - `initialOperation` defaults to 'replace'; `draw-panel.tsx:148` is unchanged and the reset keeps the initial value.
  - The narrowed `Pick<BracketData, ...>` type is satisfied by both callers (typecheck clean).
- **`?player=`**: open/close is right. `close` clears the param with `replace:true`. A param pointing at a player from another event shows a warning Result.
- **Copy change**: no test, client or admin string matched "Entry đang". The admin maps `ENTRY_IN_PUBLISHED_DRAW` through its own text (`draw-impact-text.ts:22`). The e2e asserts the new prefix.

## Recommended actions (priority)
1. I1: add the published/voided/BYE filters to openMatches, plus an e2e assertion.
2. I2: reposition the QR so it adds no height, plus a best-of-7 fit case in the browser test.
3. M1: use `createMany skipDuplicates` / `deleteMany` count, and audit only on change.
4. M2: drawer body padding 0.
5. M3, M5 when convenient; M4 as a codebase-wide follow-up.

## Unresolved questions
- Is the pre-existing 11 px best-of-7 overflow (before the QR) known or accepted? If not, it belongs to the print page owner and P21 should fix it together with I2.

**Status:** DONE_WITH_CONCERNS
**Summary:** P21 is solid: the migration is safe and additive, permissions and event scoping are right, the audit is in the same tx, and all targeted checks pass (39 e2e, 11 browser, typecheck/lint clean). Two Important bugs need fixing before merge: openMatches includes draft/voided matches (wrong WO button, stale list after a group withdrawal), and the sheet QR clips the signature on best-of-7 sheets.
**Concerns/Blockers:** I1 and I2 should be fixed before merge. M1 (409 on a concurrent check-in) and M2 (double padding) are cheap and worth doing in the same pass.
