# Phase 38a — Public team privacy, team links and the team-registration error (Group AE)

**Status: implemented, awaiting merge** · **Schema migration: none** · **Effort ~1 d** · **Depends on:** main 58ef9f3 (V1 merged). File-disjoint from 38b, 38c, 38d.

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-38a-public-team-privacy-links-and-registration-error.md`
Worktree `F:/wtt-wt/p38a`, branch `w8/p38a` from main.

## Context links
- Parent: [phase-38](phase-38-team-and-officials-follow-ups.md) req 1, 2, 3 (error-code part), 4, 7 (client cells).
- Reviews: [p34a](reports/code-reviewer-261203-p34a-public-team-api.md) M2, M3, M6 · [p34b](reports/code-reviewer-261203-p34b-public-team-ui.md) I1, M1, M3, M5, M8 · [p31b](reports/code-reviewer-261203-p31b-team-entries.md) Unresolved 1 + W8 list.
- UI rules: [W7 checklist](ui-consistency-checklist-w7.md) (K, L).
- Later overlap (no conflict now): VTTF [02e](../261204-1108-vttf-boss-feedback-priorities/phase-02e-team-side-lot-and-roster-max.md) edits `public-tie-detail.ts` (abcSide) after 38 lands; it rebases on this phase.

## Already on main (verify, do not redo)
- Client reveal guard `tie.lineups !== null` (`tie-rubbers-table.tsx:46`) and the malformed-payload unit test (`tests/unit/tie-rubbers-table.test.ts:20`).
- `loadPublicTie` uses `findUnique` → null (34a M1) and drops line-up rows of non-members (34a I3 guard).
- Server throws `TEAM_REGISTRATION_UNSUPPORTED` with a raw `UnprocessableEntityException` (`registration-submit.service.ts:53-55`). The code is in `TEAM_ERROR_CODES` (`team-contract.ts:118`) but not in `PublicAccountErrorCode` (`public-account-contract.ts:36`), `ERRORS` (`visitor-errors.ts`) or client copy → the client shows `account.errors.generic`.

## Requirements (→ phase-38 numbers)
1. **(req 1)** Narrow `PUBLIC_TIE_RUBBERS_SELECT` (`public-live-games.ts:39`) to `where: { status: 'OFFICIAL', match: { status: 'LIVE' } }`, same select. Only `publicMatchTotals` reads it, and only for a LIVE tie. Callers: `public-bracket.query.ts:47`, `public-match.serializer.ts:24`.
2. **(req 2)** `loadPublicTie`: first query reads rubbers only (no player data). Line-ups with names and both side rosters are read in a second query **only when `started`**. Unstarted ties never load a player row. Client guard stays.
3. **(req 2)** `TieLineups` `<dl>`: `aria-labelledby` → the `h3` id (deterministic `lineup-{matchNo}-{side1|side2}`), `aria-label` removed. Update the e2e locator `dl[aria-label^="Thứ tự thi đấu · "]`.
4. **(req 2, DRY)** One `PlayerNames` component (`components/players/player-names.tsx`) renders `{seed:null, quota:null, players, team:null}` via `SidePlayers`; `RubberPlayers` delegates to it (export kept); `TeamRosterTable` uses it. Markup unchanged.
5. **(req 3, client contract)** Add `'TEAM_REGISTRATION_UNSUPPORTED'` to `PublicAccountErrorCode`; `ERRORS` entry `{ status: 422, message: 'Team sub-events take no online registration' }`; the submit service throws `visitorError('TEAM_REGISTRATION_UNSUPPORTED')` (same status, code, message). Client copy `account.errors.TEAM_REGISTRATION_UNSUPPORTED`: vi "Nội dung đồng đội không nhận đăng ký trực tuyến. Vui lòng liên hệ ban tổ chức.", en "Team events do not take online registration. Please contact the organizers." No second constant: `TEAM_ERROR_CODES` keeps its entry.
6. **(req 7, client cells)** Team sides in the schedule session table (`session-table-schedule.tsx:63`) link to the team page: pass `eventSlug` to `SidePlayers`. Singles/doubles markup unchanged (`SidePlayers` ignores `eventSlug` for non-team sides).
7. **(req 4)** Withdrawn team page: no code change; tests pin today's behaviour.

## Decisions taken
- **Withdrawn-team page (req 4). Decision: keep current behaviour; owner may change later.** A team with no CONFIRMED entry → API `data: null` → client 404; the bracket keeps linking that side (34a M3 options: widen the filter, or stop linking withdrawn sides).
- Champion box (`bracket-champion.tsx:28`) and overview champions (`events/[slug]/page.tsx:66`) stay plain text: the W7 grant covers cells, cards and tables only. Owner may extend later.
- Unchanged: self-links on the team page (34b M4), two "Đôi" chips for free doubles (M2), English "Matches"/"Rubbers" (M6).

## Switch
None. Items 1–4 are privacy, accessibility or refactor work with no visible change. Item 5 corrects error copy for a request the UI never sends. Item 6 applies the approved W7 grant ("bracket, card and table cells link to the team page") to the one table that was missed.

## UI pages (for the ui-consistency checklist)
- Public tie page `/[locale]/events/[slug]/matches/[matchNo]` (line-up naming; no visual change).
- Public team page `/[locale]/events/[slug]/teams/[teamSlug]` (roster table refactor; no visual change).
- Public schedule `/[locale]/events/[slug]/info` session table (new team links).
- Account registration flow `/[locale]/account` (error copy).

## Related code files
- **Modify:** `apps/api/src/modules/public-competition/{public-live-games.ts,public-tie-detail.ts}` · `apps/api/src/modules/public-account/common/visitor-errors.ts` · `apps/api/src/modules/public-account/registrations/registration-submit.service.ts` · `packages/shared/src/public-account-contract.ts` · `apps/client/src/components/matches/{tie-lineups.tsx,tie-rubbers-table.tsx}` · `apps/client/src/components/teams/team-roster-table.tsx` · `apps/client/src/components/schedule/session-table-schedule.tsx` · `apps/client/src/i18n/{vi,en}.json` (sole client-copy owner in group AE) · `apps/client/tests/unit/account-error-copy.test.ts` · `apps/client/tests/e2e/team-events.spec.ts` (+ `support/team-events-world.ts` for a withdrawn team).
- **Create:** `apps/client/src/components/players/player-names.tsx` · `apps/api/src/modules/public-competition/public-tie-detail.test.ts` · `apps/api/test/public-team-tie-select-and-withdrawn.e2e-spec.ts` · `apps/client/tests/unit/team-lineups-and-schedule-links.test.ts`.
- **Must not touch:** `public-entry-page.query.ts`, `public-entries.query.ts`, `public-matches.query.ts`, `entry-table.tsx`, `players/[subEventCode]/page.tsx` (38d) · `public-team-page.query.ts` (no change needed) · shared settings files, `app-setting-registry.ts`, `index.ts` (38c/38d) · `apps/admin/**`.

## Implementation steps
1. `ui-consistency:finding-patterns` on the pages above; write `ui-consistency-checklist-p38a.md`.
2. Write the F tests below; confirm they fail on main.
3. API: req 1, then req 2 (split `TIE_SELECT` into `RUBBERS_SELECT` and `LINEUPS_SELECT`; keep the roster filter and `rubberPlayerIds` logic as is).
4. Shared + API: req 5; rebuild shared (`pnpm --filter @kamito/shared build`).
5. Client: `player-names.tsx`, then req 3, 4, 6; copy for req 5 in both locales.
6. Checks, then `ui-consistency:verifying` (desktop + 390 px), then tester + code-reviewer.

## Tests
- **F** `public-tie-detail.test.ts` (unit, recording client): an unstarted tie issues one `match.findUnique` whose select has no `teamLineups`/side rosters; a started tie issues the second read.
- **F** `team-lineups-and-schedule-links.test.ts`: each `<dl>` has `aria-labelledby` equal to its `h3` id and no `aria-label`; a team side in `SessionTableSchedule` renders `/vi/events/{slug}/teams/{teamSlug}`; singles and doubles cells render the same markup as before; `TeamRosterTable` names and links unchanged.
- **F** `account-error-copy.test.ts`: add `TEAM_REGISTRATION_UNSUPPORTED` to `COPIED_CODES` (both locales, not generic).
- **Pin** `public-team-tie-select-and-withdrawn.e2e-spec.ts`: an unstarted tie with saved line-ups → `lineups: null`, every rubber `side*Players: []`; a LIVE tie at 1-1 keeps card totals 1/1 and an OFFICIAL tie keeps stored totals (narrowed select); withdrawn team → `data: null`; TEAM sub-event submit → 422 `TEAM_REGISTRATION_UNSUPPORTED`, same body as before.
- **Pin** `team-events.spec.ts`: new locator; the withdrawn team URL answers 404; a schedule team link opens the team page.
- Regression: `public-team-events`, `public-team-tie-guards`, `team-sub-event-guards` (asserts the code at :104), `public-card-query-cost`, `cache-tags-coverage`; client unit + `i18n-keys`; `test:print`.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/shared build && pnpm turbo run lint typecheck --filter @kamito/shared --filter @kamito/api --filter @kamito/client
pnpm --filter @kamito/api exec vitest run src/modules/public-competition/public-tie-detail.test.ts test/public-team-tie-select-and-withdrawn.e2e-spec.ts test/public-team-events.e2e-spec.ts test/public-team-tie-guards.e2e-spec.ts test/team-sub-event-guards.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts
pnpm --filter @kamito/client exec vitest run tests/unit && pnpm --filter @kamito/client test:print
```
Client e2e: `team-events.spec.ts` against a prod build, as in the W7 gate.

## Success criteria
- No public read loads a player name for an unstarted tie (unit proof); bracket/card reads load rubbers only for LIVE ties.
- A TEAM sub-event submit shows its own copy in vi and en; API body unchanged.
- Schedule team cells link; singles/doubles markup byte-identical in unit tests.
- Withdrawn-team 404 pinned by API and e2e tests. Lint, typecheck and the listed suites green.

## Risks
| Risk | L×I | Mitigation |
|---|---|---|
| Relation filter `match.status` adds a join per card read | L×M | run `public-card-query-cost`; fall back to filtering in `publicMatchTotals` if the median rises |
| Second tie query adds latency on started ties | L×L | one extra indexed read, tie page only |
| Locator change breaks other e2e | L×L | grep `Thứ tự thi đấu ·` in `apps/client/tests` |

## Rollback
Revert the branch commit; no data or schema change.

## Unresolved questions
- Should the schedule-table link (item 6) get a switch anyway? The default here is no switch, because the link falls under the W7 grant.

## Result (2026-12-05)
- **Implemented, not merged.** Branch `w8/p38a` (worktree `F:/wtt-wt/p38a`), in integration `w8/p38-int` at 03b8c49. Not pushed.
- **Checks:** lint/typecheck pass. Related API e2e 28/28. Client unit 400 pass. Phase-38 gate client Playwright (prod, CSP enforce) 264 pass / 0 fail.
- **Review:** code-reviewer 8.5/10, no Critical/High. M1 fixed: relation filter removed from the rubber select, so a LIVE 0–0 flash cannot occur; unit test added. L5 fixed; L1 covered by a select-shape unit test. L2–L4 noted, not changed.
- **UI check:** 2 findings fixed. `TEAM_REGISTRATION_UNSUPPORTED` shows its own copy (422 allowlist only); en copy "Team competitions do not take online registration." ENTRY_INELIGIBLE keeps the general error.
- **Deviations:** UI checklist written by hand (skill not available to the agent). The e2e pin was not run red on main; only the unit test was.
- **Open (owner):** withdrawn-team 404 policy (kept); ENTRY_INELIGIBLE wording.
