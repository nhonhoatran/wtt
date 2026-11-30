# Phase 02 — Lock match rules once a draw exists (Group A)

**Status: completed (fce65bb)** · reports: `code-reviewer-261130-p02-rule-lock.md`, `ui-verify-261130-p02-rule-lock.md`

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-02-lock-match-rules-once-draw-exists.md`
Blocked by: none. Parallel with: P01, P03.
<!-- Updated: Validation Session 1 - user approved rules-locked-alert.tsx extraction; DRAFT-draw Alert adds the "delete the draft" hint (lead) -->

## Related Code Files (file ownership, this phase only)
- Modify (API): `apps/api/src/modules/sub-events/sub-events.service.ts`, `apps/api/src/modules/match-formats/match-formats.service.ts`, `apps/api/src/modules/group-scoring-rules/group-scoring-rules.service.ts`
- Create (API): `apps/api/src/modules/sub-events/sub-event-rules-lock.ts`, `apps/api/src/common/crud/rule-catalog-lock.ts`, `apps/api/test/match-rule-lock.e2e-spec.ts`
- Modify (admin): `apps/admin/src/pages/event-hub/{sub-event-edit-modal.tsx,sub-event-format-fields.tsx,sub-events-tab.tsx,sub-event-labels.ts}`, `apps/admin/src/resources/match-formats/match-format-form.tsx`, `apps/admin/src/resources/group-scoring-rules/{group-scoring-rule-form.tsx,tiebreaker-list-field.tsx}`, `apps/admin/src/components/sortable-list-field.tsx` (add `disabled`), `apps/admin/test/sub-event-labels.test.mjs`
- Create (admin): `apps/admin/src/components/rules-locked-alert.tsx` — pending the user's yes on extraction (checklist Q2). Fallback: each of the 3 forms writes the same one-line `Alert` and the file is not created.
- Must not touch: `apps/api/src/common/filters/**` (P03), `common/crud/catalog-crud.ts` (P07), `apps/admin/src/pages/event-hub/{draw-labels.ts,draw-types.ts,sub-event-columns.tsx}` (read only; draw-labels is P05's), `apps/admin/src/api/http-client.ts`, `apps/admin/src/app.tsx`, draw / round services, `docs/**`.

## Context Links
- Audit B-F1. `ui-consistency-checklist.md` section (b) (lines 39-50) and New copy row (b) (line 126).
- Sub-event: `sub-events.service.ts:104-137` (no lock; `resolveFormat` re-resolves defaults even for unchanged fields), `sub-event-dtos.ts:42-44`, `sub-event-format.ts:21-42` (`:33` KNOCKOUT → rule null).
- Draws and standings: `draw-generation.service.ts:29-33` (`lockSubEvent` first, then reads the sub-event), `round-format-view.ts:20-21` (`pickMatchFormat`), `group-standings.service.ts:46` (default-rule fallback).
- Catalogs: `catalog-crud.ts:111-127` (update: `lockDefault` → `existing` read with `config.include` in the tx → `prepare`), `match-formats.service.ts:36-47`, `group-scoring-rules.service.ts:44-68`, `tournament-catalog.prisma:92-108` (MatchFormat is referenced by SubEvent, Draw and Round).
- Must stay possible: `group-withdrawal.service.ts:40-45` (`WITHDRAWAL_POLICY_MISSING` asks BTC to set the policy in the rule). Readers of `maxEntries`: only `entry-eligibility.service.ts:82-83` and `apps/worker/src/import/commit-row.ts:98`.
- Approved path: `round-format.service.ts:18-50` (SubEvent + Draw locks, expectedVersion, `ROUND_STARTED`).
- Admin: `sub-event-edit-modal.tsx:35-44` (PATCH sends every field), `:50-54` (`error.errors` → field errors); `sub-events-tab.tsx:32-35` (draws overview); `draw-labels.ts:44` (`overviewOf`); `catalog-form-pages.tsx:50-60`. `http-exception.filter.ts:61` passes `fields` through for any status, so `DETAIL_KEYS` does not change.

## Overview
Priority P1, before the first real event. Status: completed. Effort: M (~1 d).
Short-term B-F1 fix: once a sub-event has any draw, its rule fields are frozen, and match formats and scoring rules in use keep their rule numbers. No draw snapshot (YAGNI while both edit paths are locked). A mid-event format change goes through the per-round select.

## Key Insights
- **Rule fields of a sub-event:** `format`, `matchFormatId`, `groupScoringRuleId`, `hasQualifying`. These shape the draw (`draw-params.service.ts:44,65`, `event-progress.ts:12-15`).
- **Stay editable:** `maxEntries` only gates new entries (an overridable CAPACITY issue), and draws are generated from confirmed entries. `rankingListId`, `name`, `nameEn` and `order` stay editable too.
- **Compare values, not presence:** the modal sends every field on each save.
- **No default re-resolution on a locked row:** otherwise a legacy GROUP_KNOCKOUT row with a null rule would "change" on every save.
- **Which 409:** any PUBLISHED draw → `SUB_EVENT_RULES_LOCKED`. DRAFT draws only → `SUB_EVENT_HAS_DRAFT_DRAW` (delete the draft, edit, generate again).
- **Lock order:** `lockSubEvent` first, as draw generation does. This closes the edit ‖ generate race.
- **MatchFormat:** locked while it is referenced by a sub-event that has a draw, a `Draw.matchFormatId` or a `Round.matchFormatId` (`usage()` counts sub-events only).
  - Rule fields: `bestOf`, `pointsPerGame`, `winBy` (validation, and group awards in `group-match-scoring.ts:67-81`).
  - `estimatedMinutes` is scheduling-only (`match-duration.ts:10`) and stays editable (checklist list).
- **GroupScoringRule rule fields:** the 4 point fields, `unfinishedMatchScoring`, `awardedGamePoints`, `tiebreakers`. `withdrawalPolicy` locks only once it is set: null → value stays allowed.
- **Benign race:** a format edit ‖ the first draw of a referencing sub-event. That draw is DRAFT, and no match is validated before publish. Documented, not locked.
- **Residual (legacy only):** the default-rule fallback for a null-rule GROUP_KNOCKOUT row is not counted as a reference.

## Requirements
Functional
- **Sub-event PATCH** `PATCH /admin/events/:eventId/sub-events/:id`. Inside the tx: `lockSubEvent` → re-read the row. If any draw exists and a rule field in the body differs from the row → 409 with `fields: {<field>: 'Đã khóa vì nội dung đã có bốc thăm'}`, and nothing is written. Equal values pass, and the other fields save.
- **Catalog PATCH while locked:** a locked field whose prepared value differs → 409 `MATCH_FORMAT_LOCKED` / `GROUP_SCORING_RULE_LOCKED` with `fields`. These still save: `name`, `nameEn`, `isActive`, `isDefault`, MatchFormat `estimatedMinutes`, and GSR `withdrawalPolicy` while it is null.
- **Read payload:** `rulesLocked: boolean` on list, get, create and update responses of both catalogs (checklist blocking item 1).
- **UI:** one info Alert with the reason, and each locked control `disabled` (label and `extra` kept). The save button stays.
Non-functional: Vietnamese copy, files < 200 lines, no new route, no migration, module error mappers unchanged.

| Code (409) | Server message |
|---|---|
| `SUB_EVENT_RULES_LOCKED` | Nội dung đã có bốc thăm nên không đổi được thể thức. Muốn đổi thể thức trận cho một vòng, chọn ở tab Bốc thăm. |
| `SUB_EVENT_HAS_DRAFT_DRAW` | Nội dung đã có nhánh nháp nên không đổi được thể thức. Xóa nhánh nháp ở tab Bốc thăm, sửa thể thức rồi bốc lại. |
| `MATCH_FORMAT_LOCKED` | Thể thức này đang dùng ở nội dung đã có bốc thăm nên không đổi được số ván và điểm. Hãy tạo thể thức mới với thông số cần dùng. |
| `GROUP_SCORING_RULE_LOCKED` | Luật này đang dùng ở nội dung đã có bốc thăm nên không đổi được cách tính điểm. Hãy tạo luật mới với cách tính cần dùng. |

The UI Alerts use exactly the 3 checklist (b) strings (sub-event, format, rule).

## Architecture
```ts
// sub-event-rules-lock.ts
export const SUB_EVENT_RULE_FIELDS = ['format', 'matchFormatId', 'groupScoringRuleId', 'hasQualifying'] as const;
export async function resolveRuleUpdate(tx: Tx, row: SubEvent, body: UpdateSubEventBody) {
  const draws = await tx.draw.findMany({ where: { subEventId: row.id }, select: { status: true } });
  if (!draws.length) return { ...body, ...(await resolveFormat(tx, nextFormat(row, body), unchangedIds(row))) }; // today's path
  const changed = SUB_EVENT_RULE_FIELDS.filter((f) => body[f] !== undefined && body[f] !== row[f]);
  if (changed.length) throw rulesLockedError(draws.some((d) => d.status === 'PUBLISHED'), changed);
  return omit(body, SUB_EVENT_RULE_FIELDS); // a locked row never re-resolves defaults
}
// common/crud/rule-catalog-lock.ts
export const DRAWN_SUB_EVENTS = { where: { draws: { some: {} } } } as const;
export const isRulesLocked = (row: { _count?: Record<string, number> }) => Object.values(row._count ?? {}).some((n) => n > 0);
export const ruleView = <T extends { _count?: object }>({ _count, ...rest }: T) => ({ ...rest, rulesLocked: isRulesLocked({ _count }) });
export function assertRuleFieldsUnchanged(data: object, existing: object, fields: string[], error: (f: string[]) => ConflictException): void; // keys present in data only; JSON compare
// match-formats.service.ts config: include: { _count: { select: { subEvents: DRAWN_SUB_EVENTS, draws: true, rounds: true } } }
// group-scoring-rules.service.ts config: include: { _count: { select: { subEvents: DRAWN_SUB_EVENTS } } }
```
Data flow:
- **Sub-event PATCH:** `requireSubEvent` (404) → ranking-list check → tx [`lockSubEvent` → row → `resolveRuleUpdate` → update → `markRankingDirty` if the list changed → audit (`before` = locked row)] → tails unchanged.
- **Catalog PATCH:** tx [`lockDefault` → `existing` with `_count` (fresh) → `prepare` (normalise, then assert when locked) → update → audit].
- **Admin:** the tab passes `draws = overviewOf(overview.data, editing.id)?.draws`. The modal sets `locked = subEventRulesLocked(draws)`; undefined (overview not loaded) → not locked, and the server still guards. The catalog pages read `record.rulesLocked`.

## Implementation Steps
1. **Helpers:** `rule-catalog-lock.ts` and `sub-event-rules-lock.ts` as sketched; the 409 builders carry the codes, messages and `fields` above.
2. **MatchFormatsService:** `config.include` = the `_count` above. In `prepare`, after `resolveDefaultFlag`: `if (existing && isRulesLocked(existing)) assertRuleFieldsUnchanged(data, existing, ['bestOf','pointsPerGame','winBy'], matchFormatLocked)`. `toView = ruleView`.
3. **GroupScoringRulesService:** include `_count.subEvents`.
   - Locked fields: the 4 point fields, mode, awarded, tiebreakers, and `withdrawalPolicy` when `existing.withdrawalPolicy !== null`.
   - Compare the final prepared data (the COUNT_PLAYED_ONLY normalisation included). `toView` keeps `withdrawalPolicyMissing` and adds `rulesLocked`.
4. **`SubEventsService.update`:**
   - `requireSubEvent` and the ranking-list check stay outside the tx.
   - Inside: `lockSubEvent(tx, id)` → `findUnique` (null → `SUB_EVENT_NOT_FOUND`) → `data = await resolveRuleUpdate(tx, row, body)` → write → audit `before` from the locked row.
   - Remove the pre-tx `resolveFormat`. Net fewer lines.
5. **Admin pieces:** `rules-locked-alert.tsx` = `({ message }) => <Alert type="info" showIcon message={message} style={{ marginBottom: token.margin }} />`. `sub-event-labels.ts` gets `subEventRulesLocked(draws?: { status: string }[]) => (draws?.length ?? 0) > 0` and `SUB_EVENT_RULES_LOCKED_TEXT`.
6. **Sub-event modal wiring:**
   - `sub-events-tab.tsx` passes `draws`.
   - `sub-event-edit-modal.tsx` (prop `draws?: DrawRef[]`): Alert above `<Form>`, `<SubEventFormatFields disabled={locked} />`, hasQualifying `<Switch disabled={locked} />`.
   - `sub-event-format-fields.tsx` (`disabled?`): Radio.Group and both Selects disabled; skip the default-fill effect when disabled.
7. **`match-format-form.tsx`:** `rulesLocked?: boolean` on the record. `MatchFormatFields({ isDefault, rulesLocked })` renders the Alert first; bestOf, pointsPerGame and winBy get `disabled`.
8. **`group-scoring-rule-form.tsx`:** the same (rule copy).
   - Disabled when locked: points, mode, awarded, tiebreakers. `withdrawalPolicy` only when `rulesLocked && record.withdrawalPolicy !== null`.
   - `tiebreaker-list-field.tsx` and `sortable-list-field.tsx` gain `disabled` (row buttons disabled, `useSortable({ id, disabled })`, add-Select hidden).
9. **Tests and checks:** run the tests on HEAD first and record that the F ones fail.

## Tests
API e2e `apps/api/test/match-rule-lock.e2e-spec.ts` (real Postgres).
- Fixtures: `createEventFixtures` plus own catalogs. Draw rows for the status cases are inserted with `kit.prisma.draw.create`. One real draw (4 entries via `DrawFixtureKit`) is generated and published through the API for the round case.
- Cleanup: event first, then own formats and rules.
- **F** = must fail on HEAD.
1. No draw: PATCH format / matchFormatId / hasQualifying → 200 (regression).
2. **F** DRAFT draw: matchFormatId → 409 `SUB_EVENT_HAS_DRAFT_DRAW` + `fields.matchFormatId`, row unchanged; hasQualifying flipped → 409.
3. **F** PUBLISHED draw: format → KNOCKOUT → 409 `SUB_EVENT_RULES_LOCKED` (rule id kept); `matchFormatId: null` (= default) → 409.
4. PUBLISHED: the modal's full body (same rule values) + new name, maxEntries, rankingListId null → 200 and saved (regression).
5. **F** Legacy GROUP_KNOCKOUT row with a null rule (via prisma) + PUBLISHED draw: PATCH `{name}` → 200, rule still null (HEAD writes the default).
6. **F** Format used by a drawn sub-event: bestOf → 409 `MATCH_FORMAT_LOCKED` + `fields.bestOf`. The full form body with the same numbers + new name / estimatedMinutes / isActive → 200.
7. **F** A format referenced only by a Round override (`PATCH /admin/rounds/:id` → 200, approved path): a bestOf edit → 409. A format used only by an undrawn sub-event: bestOf → 200.
8. **F** `GET` list and get of match-formats and group-scoring-rules carry `rulesLocked` true/false as expected.
9. **F** Rule in use:
   - pointsWin → 409 `GROUP_SCORING_RULE_LOCKED`; tiebreakers reordered → 409;
   - withdrawalPolicy null → KEEP → 200, then KEEP → VOID → 409;
   - name → 200.

Admin unit `apps/admin/test/sub-event-labels.test.mjs`: **F** `subEventRulesLocked(undefined | [])` → false; with a DRAFT or a PUBLISHED draw → true.
Regression: sub-events, catalogs, draws, draw-post-publish, match-results e2e. Specs that set formats via `kit.prisma` bypass the API on purpose.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target   # must print localhost:5433/kamito_tt_phase12_test
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/match-rule-lock.e2e-spec.ts test/sub-events.e2e-spec.ts test/catalogs.e2e-spec.ts test/draws.e2e-spec.ts test/draw-post-publish.e2e-spec.ts test/match-results.e2e-spec.ts test/permission-coverage.e2e-spec.ts
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
```
- Stop the dev worker during API e2e.
- `catalogs.e2e-spec.ts` switches the default format and rule while it runs, so do not run it at the same time as another phase's e2e on the same DB.
- Then run the ui-consistency verifying pass against checklist (b).

## Todo List
- [x] F tests fail on HEAD — implementer ran the new spec on unmodified services: 7 failed / 2 passed (tests 2,3,5,6,7,8,9 = F), fix round: 8 failed on stashed src incl. race test (lead, from implementer hand-back)
- [x] API: catalog lock + sub-event lock (match-rule-lock 9/9, race 1/1 in gate)
- [x] Admin: Alert, modal, 2 forms, sortable `disabled`
- [x] Tests green; lint / typecheck

Sync notes: browser check owed (`ui-verify` §Browser check owed; static read only). Reviewer I1 (DRAFT hint named a missing button) and I2 (format delete bypass) are fixed in code (`Xóa bản nháp` button; `rounds` count in `match-formats.service.ts`), but no report records the re-review. Open user copy point: "tab Bốc thăm" hint only applies to bracket rounds (C2).

## Success Criteria
- Every F test fails on HEAD and passes after; the regression suites are green.
- Admin: a drawn sub-event, an in-use format and an in-use rule each show one info Alert (checklist copy). Rule controls are disabled, and the other fields save.
- Draw and round code paths unchanged; no migration.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| BTC needs a format change mid-event | M×M | Per-round select; create a new format; for DRAFT, delete and regenerate |
| A legacy null-rule row can no longer be edited | L×M | The locked path never re-resolves (test 5); the UI skips default-fill when disabled |
| Stale page (no draw yet when it was opened) / format edit ‖ first draw | M×L | Server 409 `fields` lands on the existing error path; the race only ever hits a DRAFT draw |
| The `WITHDRAWAL_POLICY_MISSING` recovery gets blocked | L×H | null → value stays allowed (test 9) |

## Security Considerations
Permissions unchanged. The only new data is the `rulesLocked` boolean. Audit rows are written only on success.

## Next Steps
- Docs (docs-manager after Group A): draws-and-groups (rule lock) and the code-standards error table (4 codes).
- The draw snapshot waits on audit Q3.
- Rollback: revert the commit; no data change.

## Unresolved questions
1. Should the Alert of a DRAFT-only sub-event add "Xóa nhánh nháp ở tab Bốc thăm để đổi thể thức."? Default: no; the server 409 carries the hint.
2. `rules-locked-alert.tsx` waits on the user's yes (checklist Q2).
