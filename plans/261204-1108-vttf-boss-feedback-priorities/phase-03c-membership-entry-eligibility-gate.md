# Phase 03c — Membership entry-eligibility gate (Wave V3, group V3-B)

**Status: merged into main `e7870f5` (2026-12-08); V3/V4 integration gate GREEN (`tester-261207-v34-integration-gate.md`), subsequent V5/V8/V9 regression recorded** (03c review 7.5 → 8.5 after fix round 1; fix round 2 in 83d1013) · **Schema migration: no**
Cook: `/ck:cook --parallel f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-03c-membership-entry-eligibility-gate.md`
Blocked by: 03b (needs `Membership`, `packages/shared/src/membership.ts`, `membership-settings.ts`). Runs alone in V3-B.

## Context Links
- Plan D3 ("áp cho mọi VĐV trong Entry … nhập tay, import và đăng ký online; lỗi trả mã riêng"), priorities row 3c.
- Docs: `docs/architecture-players-and-imports.md` § "Kiểm tra đăng ký (eligibility)" (issue table, 422 `ENTRY_INELIGIBLE`, ADMIN override of `overridable` issues), § "Nội dung đồng đội (W7)"; `docs/online-registration.md` (visitor errors).
- Code (verified): `packages/shared/src/entry-eligibility.ts` (`EligibilityIssueCode` :23-30, `checkEntryEligibility` :84, `checkTeamMemberEligibility` :104); `apps/api/src/modules/entries/entry-eligibility.service.ts` (`assess` :67, `assessTeamMember` :92, `resolveOverride` :98); call sites: `entry-creation.service.ts:49` (manual add + online-registration approve via `registration-approval.service.ts`), `entries.service.ts:80` (re-confirm), `public-account/registrations/registration-submit.service.ts:71` (typed partner assessed under a throwaway id, :69), `teams/team-roster.service.ts:64` (member add); worker `apps/worker/src/import/{validation-context.ts, row-evaluator.ts:93, commit-row.ts:89}`; API `apps/api/src/modules/imports/import-row-revalidation.ts:85`; visitor mapping `public-account/common/visitor-errors.ts:54` (`rethrowEligibilityForVisitor` keeps only issue codes); client copy `apps/client/src/lib/public-account/account-error-copy.ts`.

## Overview
Priority P1 · Effort ~1.5 d. With `membership.requiredForEntry` on, every real player in a new or re-confirmed entry must have a `Membership` with status PAID or WAIVED for the event year; otherwise issue `MEMBERSHIP_REQUIRED` (non-overridable). Off (default) = no query, no change.

## Key Insights
- **Override = WAIVED**, no per-entry bypass: the issue is `overridable: false`, so `assess` throws before capacity/duplicate checks like `PLAYER_COUNT`. BTC who wants an exception waives the year on `/memberships` (audited there with a note). One rule, one audit trail.
- Year = `membershipYearOf(event.startDate)`: `Event.startDate` is `@db.Date` (local calendar date, `tournament-event.prisma:18`) → `getUTCFullYear()` is the Asia/Ho_Chi_Minh year by construction; no tz math needed.
- The pure rule must stay DB-free (shared is used by worker and API): pass the set of valid player ids in.
- Typed partners (online doubles without a profile) have no Player → skipped at submit; the gate bites at approve, when `EntryCreationService` assesses the created profile.
- New players created by an import row have no membership → that row is ERROR while the switch is on (expected; message says why).
- Existing entries are not re-checked when the switch is turned on (gate applies to writes). Documented.

## Requirements
- Code `MEMBERSHIP_REQUIRED`, message `"{fullName} chưa có hội viên năm {year} (chưa đóng phí hoặc chưa được miễn)"`, `playerId` set, `overridable: false`.
- Applies to: manual add (`POST /admin/sub-events/:id/entries`), bulk/approve paths via `assess`, re-confirm (`PATCH /admin/entries/:id` → `assess`), online submit (visitor 422 `ENTRY_INELIGIBLE` with `issues:[{code:'MEMBERSHIP_REQUIRED'}]`), online approve, Excel import validate + commit + row re-validation, team member add (422 `TEAM_MEMBER_NOT_ELIGIBLE`, even with `overrideReason`).
- Not applied to: team creation (no members yet), withdrawals, draws, player merge.
- Setting read once per request / per import job; worker uses `readSetting`.

## Architecture
```
shared/membership-eligibility.ts  membershipIssues(players, validIds:Set, year) → EligibilityIssue[]   (pure)
API  EntryEligibilityService.membershipIssues(tx, subEvent, players, skipIds?)
       setting off → [] ; on → SELECT playerId FROM Membership WHERE year=Y AND status IN (PAID,WAIVED) AND playerId IN (...)
     assess(): rule issues → + membership issues → any non-overridable → throw ineligible (unchanged flow)
     team-roster.addMember(): membership issue → 422 TEAM_MEMBER_NOT_ELIGIBLE before override handling
Worker validation-context: required flag + validIds for indexed players → RowEvaluator.checkEntry adds issues
       commit-row: re-query inside the batch tx (row status ERROR if missing now)
```

## Related Code Files
- **Create:** `packages/shared/src/membership-eligibility.ts` (+ `.test.ts`); `apps/api/test/membership-entry-gate.e2e-spec.ts`; `apps/worker/src/import/membership-lookup.ts`
- **Modify:** `packages/shared/src/{entry-eligibility.ts (code union only), membership-settings.ts (append `requiredForEntry`), index.ts}`; `apps/api/src/modules/entries/entry-eligibility.service.ts`; `apps/api/src/modules/teams/team-roster.service.ts`; `apps/api/src/modules/public-account/registrations/registration-submit.service.ts` (pass typed partner id as skip); `apps/api/src/modules/imports/import-row-revalidation.ts`; `apps/worker/src/import/{validation-context.ts, row-evaluator.ts, commit-row.ts, commit-types.ts}`; `apps/worker/src/processors/import-commit-processor.ts` (load flag + year into `CommitSettings`); `apps/client/src/{lib/public-account/account-error-copy.ts, i18n/vi.json, i18n/en.json}`; `apps/admin/src/pages/event-hub/add-entry-feedback.tsx` (only if it hard-codes issue codes — check first; generic message rendering needs no change)
- **Delete:** none
- **Must not touch:** `Membership` schema / admin membership UI (03b), player import files (03a), V4 files.

## Implementation Steps
1. **ui-consistency:finding-patterns** on the add-entry feedback, import preview error cells, team roster modal error and the visitor registration error box (only copy/links may change).
2. Shared: add `'MEMBERSHIP_REQUIRED'` to `EligibilityIssueCode`; `membershipIssues(players: Pick<EligibilityPlayer,'id'|'fullName'>[], validIds: ReadonlySet<string>, year: number)`; setting `membership.requiredForEntry` (boolean, default false, group `membership`, label "Bắt buộc hội viên khi đăng ký dự giải", description "Bật: mọi VĐV trong đăng ký (đơn, cả hai VĐV đôi, mọi thành viên đội) phải có hội viên năm của ngày khai mạc ở trạng thái Đã đóng hoặc Miễn. Áp cho nhập tay, import Excel, đăng ký trực tuyến và thêm thành viên đội.").
3. API service: `membershipIssues(tx, subEvent, players, skipIds = [])` → `[]` when setting off; `SUB_EVENT_RULES_INCLUDE` already selects `event.startDate`. `assess(tx, subEvent, players, excludeEntryId?, opts?: { membershipSkipIds?: string[] })`: append before the non-overridable throw at :74.
   ```ts
   const issues = [...checkEntryEligibility(...), ...(await this.membershipIssues(tx, subEvent, players, opts?.membershipSkipIds))];
   if (issues.some((i) => !i.overridable)) throw ineligible(issues);
   ```
4. Team roster `addMember`: after `loadPlayers`, `const gate = await this.eligibility.membershipIssues(tx, subEvent, [player!]); if (gate.length) throw new UnprocessableEntityException({ code: 'TEAM_MEMBER_NOT_ELIGIBLE', message: gate[0].message, issues: issueSummary(gate) })`.
5. Online submit: pass `{ membershipSkipIds: typed ? [typed.id] : [] }`. Client copy for issue code `MEMBERSHIP_REQUIRED`: vi "VĐV chưa có hội viên năm của giải. Đóng phí hội viên ở mục Hội viên trong tài khoản, hoặc liên hệ BTC." / en "This player has no membership for the event year. Pay the membership fee in the Membership section of your account, or contact the organisers." (link to `/account#membership` when 03b's section exists).
6. Worker: `membership-lookup.ts` `loadValidMemberIds(prisma|tx, playerIds, year)`; `validation-context.ts` reads the flag, computes year from `event.startDate`, loads ids for the indexed players → `context.membership = { required, year, validIds }`; `RowEvaluator.checkEntry` appends `membershipIssues` for slots with a real `playerId` and for new-player slots (they are never valid) → messages; row is ERROR (non-overridable), `overridable` stays false. `commit-row.ts`: same check with `tx` and the real ids after `resolveSlot` (new players fail). `CommitSettings` gains `membership: { required, year }`.
7. API `import-row-revalidation.ts` (operator decision PATCH): same check via the service helper.
8. **ui-consistency:verifying** (copy shows, no override field offered for this issue: the admin override input already keys on `overridable`).

## Todo List
- [x] finding-patterns · [x] F tests red · [x] shared code + setting · [x] API assess/team/submit · [x] worker validate/commit · [x] import row revalidation · [x] client copy · [x] verifying

## Success Criteria (F = must fail on HEAD)
- **F** `membership-eligibility.test.ts`: one issue per missing player, none when valid, message has year.
- **F** `membership-entry-gate.e2e-spec.ts` (setting toggled per test via the settings API or direct `AppSetting` upsert in fixtures):
  - off: entry without membership → 201 (unchanged).
  - on: singles without → 422 `ENTRY_INELIGIBLE` `MEMBERSHIP_REQUIRED`, ADMIN `overrideReason` still 422; PAID → 201; WAIVED → 201; PENDING → 422; membership of another year → 422; event starting 2027-01-01 checks year 2027.
  - doubles: one partner missing → 422 naming that partner.
  - team member add without → 422 `TEAM_MEMBER_NOT_ELIGIBLE` even with `overrideReason`.
  - online submit (owned player without) → 422 visitor issue code; typed partner skipped; approve creating the partner profile → 422.
  - import: validate marks the row ERROR with the message; commit after the membership is marked PAID in between succeeds on re-validate.
- Regression: `entries.e2e-spec.ts`, `team-entries.e2e-spec.ts`, `imports*.e2e-spec.ts`, `public-account-registrations.e2e-spec.ts`, worker tests, shared `entry-eligibility.test.ts` — green unchanged.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/shared test && pnpm --filter @kamito/api typecheck
pnpm --filter @kamito/api exec vitest run test/membership-entry-gate.e2e-spec.ts test/entries.e2e-spec.ts test/team-entries.e2e-spec.ts test/imports.e2e-spec.ts test/imports-worker.e2e-spec.ts test/public-account-registrations.e2e-spec.ts
pnpm --filter @kamito/worker typecheck && pnpm --filter @kamito/worker test && pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/admin typecheck
```

## Switch
| Key | Default | Read where | Effect |
|---|---|---|---|
| `membership.requiredForEntry` | `false` | `EntryEligibilityService.membershipIssues` (API), `validation-context.ts` + `import-commit-processor.ts` (worker) | On: every real player in a new/re-confirmed entry and every team member added needs PAID/WAIVED for the event year; off: no query, identical behaviour |

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Switch turned on mid-registration blocks many BTC actions | M×M | Admin `/memberships` bulk waive/paid; description warns; turn on before registrations open |
| Worker and API disagree (setting cached) | L×M | both read per job/request, no cache |
| Import of new players always fails while on | M×L | expected; order of work: player import (03a) → mark memberships → entry import |
| `assess` signature change breaks callers | L×L | optional 5th param; typecheck |

## Security Considerations
- No new routes; membership status only leaves the server as an issue code (visitor) or message with the player's own name (admin). Override stays ADMIN-only and cannot bypass this code.

## Next Steps
- V3 gate: run V3 e2e suite + rollback rehearsals of 03a/03b. Follow-up: admin report "VĐV trong giải chưa có hội viên" when the switch is turned on late.

## Unresolved questions
- Q1 Allow ADMIN per-entry override instead of WAIVED? (recommend no). Alternative: set `overridable: true` → existing override flow + audit reason; 1-line change.
- Q2 Re-check existing entries when the switch is turned on? (recommend no, writes only). Alternative: read-only warning list per event.

## Lead decisions (Session 2 — override defaults above where they differ)
- WAIVED is the only override. Turning the switch on does not re-check existing entries; re-confirm paths check as usual.
See [decisions](decisions.md).
