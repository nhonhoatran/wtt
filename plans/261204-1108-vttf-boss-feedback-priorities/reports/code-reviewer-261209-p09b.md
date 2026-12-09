# Code review — phase 09b ELO ranking method (2026-12-09)

Range `1fb0ede..a329a8e` (12 commits, 55 files, +1538/−60). Worktree `F:/wtt-wt/v9-09b`.
Score: **7.5/10**. 0 Critical, 2 High, 3 Medium, 6 Low.

## Verified
- PLACEMENT path: ELO branch returns before any PLACEMENT code; PLACEMENT path unchanged except the list select (+3 cols) and an extra `method: 'PLACEMENT'` on the job result (additive). `replaceDraftSnapshot` without `method` writes the same columns as before (DB default PLACEMENT). Cache tags/route-tag rules untouched; event points query tagged `rankings()` so a method flip revalidates it.
- ELO math (`packages/ranking-engine/src/elo-rating.ts`): expectation formula correct; pre-event ratings frozen (deltas collected, applied after the match loop); match order `(matchNo, matchId)`, event order `(endDate, startDate, eventId)`; per-event delta = `round(after) − round(before)` telescopes, so `initial + Σdelta = round(rating)` for integer initial ratings. E3 rules match spec (RETIRED needs ≥1 game; null resultType excluded).
- Freezing: snapshot `method/eloK/eloInitialRating` written at draft time; the existing whole-row `ranking_snapshot_guard` covers the new columns. Public list info, home, overview, unit page and player ranks read method from the snapshot; payloads cached without `method` fall back to PLACEMENT in the client (`rankingScoreLabels(undefined)`, `method === 'ELO' && elo`), and in admin (default param).
- Migration add-only, NOT NULL with constant defaults (no table rewrite, no trigger fires), CHECKs on the list, rollback block present (rehearsed per dev report).
- 422: merged-value check (method/kind/unitTable) on create and PATCH; zod bounds + SQL CHECKs.
- Tests run: engine 89/89; API `ranking-elo-method` + `public-rankings-elo` 14/14 on `kamito_tt_w1p36c_test` (includes the 5,000 matches under 3 s check); client `i18n-keys` green. Files changed are all <200 lines (two old e2e specs were already over). No deleted code, no CSS, no new hex values.

## High
**H1. Admin ranking board is not ELO-aware.** `apps/admin/src/pages/ranking/ranking-board-table.tsx:91,104-107`, `ranking-board-stats.tsx:21-29`. This is the main "Bảng xếp hạng" page and shows the working snapshot (newest draft or published). For an ELO snapshot it shows "Điểm", "Số giải tính điểm", the PLACEMENT breakdown (stage and "Hiệu lực" columns over ELO items), "Điểm kỳ trước"/"Chênh lệch" against a PLACEMENT period (for example 1516 vs 80 shows +1436), and "Điểm hết hạn trong kỳ" summed from the ledger. Only the preview page was changed. Fix: pass `snapshot.method` into `RankingBoardTable` and on to `SnapshotBreakdownTable method={...}`. Change the column titles the same way as `snapshot-rank-table.tsx`. Hide the expired-points card when the method is ELO (or have the summary return `expiredPoints: null` for ELO). H2 makes "kỳ trước" mean the same method. Add a browser case to `ranking-elo-method.browser.mjs`.

**H2. (Lead decision) `findPreviousSnapshot` compares across methods.** `apps/api/src/modules/ranking-snapshots/ranking-snapshot-previous.ts:20-31`. It is used by summary (`ranking-snapshot-summary.service.ts:19`), rows `previousPoints` (`ranking-snapshots-query.service.ts:57`) and publish (`ranking-snapshot-publish.service.ts:85`). Fix: add `method` to the snapshot argument and the callers' `select`, then filter `method: snapshot.method` **for summary and rows only**. Publish uses the previous snapshot for `changedPlayerIds`, which decides which player pages get revalidated. That diff must stay against the newest published snapshot of any method, because that is what the public pages show now. With a method-aware filter, the sequence ELO → PLACEMENT → ELO would compare against the old ELO period and leave player pages showing PLACEMENT figures. Suggested API: `findPreviousSnapshot(client, snapshot, { sameMethod: true })` in summary and rows; publish keeps the current call. Add an e2e test covering ELO → PLACEMENT → ELO.

## Medium
**M1. Worker PLACEMENT draft movement still reads ELO periods.** `apps/worker/src/processors/ranking-snapshot-processor.ts:43` calls `loadPreviousRanks(deps.prisma, listId)` with no method. After an ELO period is published, the next PLACEMENT draft's `previousRank/movement` comes from ELO ranks, which breaks E5 ("previousRank only against the same method"). Fix: pass `'PLACEMENT'`. Results stay identical for every list that never used ELO, since all its snapshots default to PLACEMENT. Add the mirror case of the existing ELO movement test.

**M2. The public ELO panel has no wins/matches (E8, checklist meta line `{wins}/{matches}`).** `publicBreakdown` (`apps/api/src/modules/public-rankings/public-ranking.serializer.ts:65-74`) drops the keys, so `elo-breakdown-panel.tsx:370` shows only `eventTypeCode · date`. The deviation is documented. Choose one: accept it and amend the checklist and E8, or add optional `matches?`/`wins?` to `PublicPointsBreakdown`, set only when both are numbers. That change is additive and backward-compatible, and the meta line can then render them.

**M3. Admin form: kind → DOUBLES keeps ELO selected.** `apps/admin/src/resources/ranking-lists/ranking-list-method-fields.tsx:178`. On create, picking ELO and then "Đôi" leaves the disabled ELO radio checked and the K fields visible, and saving returns 422. Fix: when the watched `competitorKind` becomes DOUBLES and `method === 'ELO'`, set `method` to PLACEMENT. This mirrors the unit-table reset, for example in the kind `Radio.Group` `onChange` or in a `useEffect` on `kind`.

## Low
- **L1** There is no DB CHECK linking `RankingSnapshot.method` to its parameters. The serializer (`public-ranking.serializer.ts:37`) silently falls back to the live list's `eloK`/`eloInitialRating` when they are null, against E5. Either drop the fallback (show `elo: null`) or, in a later migration, add `CHECK (("method"='PLACEMENT' AND "eloK" IS NULL AND "eloInitialRating" IS NULL) OR ("method"='ELO' AND "eloK" IS NOT NULL AND "eloInitialRating" IS NOT NULL))`.
- **L2** Two concurrent PATCHes (one sets `method: ELO`, the other sets `unitTableEnabled: true`) each pass the merged check against a stale `existing`. The worker ignores the unit table for ELO, so no data goes wrong, but the public `hasUnitTable` reads the live list and shows the view switch to an empty unit page. Fix: lock the row (`SELECT … FOR UPDATE`) in `prepare`, or accept.
- **L3** `player-current-ranks.tsx:18` calls `.toLowerCase()` on "Điểm ELO", which gives "1.516 điểm elo". Lowercase only for PLACEMENT, or add a lowercase key.
- **L4** `player-hero-stats.tsx:14` branches on the method itself instead of going only through the helper (checklist DRY rule). This is acceptable because `profile.points` differs from `rankings.points`. Optionally let the helper take an override for the placement label.
- **L5** `elo-rating.ts:41,45` uses `localeCompare` for the id tie-breaks. That is ICU collation, so the order depends on locale data. Use plain `<`/`>` code-unit comparison for a guaranteed deterministic order.
- **L6** The ELO list page still shows the "Cách tính điểm" guide link and `snapshotNote`, both of which describe placement points. Hide the guide link for ELO or confirm the copy with the owner.

## Info
- ELO drafts and publishes are still blocked by dirty ledger sub-events ("chưa tính lại"). That is intended: it also catches result corrections. It belongs in the BTC guide.
- `loadEloMatches` replays the full history on every draft (no window). This is fine per E6; the 5,000-match check passes.

## UI verification (static, `ui-consistency-checklist-p09b.md`)
- Admin form: position, Radio + extra, doubles disabled + hint, ELO fields (min/max/precision/suffix, extras), unit switch reset + child hidden, `initialValues` from constants, 422 under the field: **pass**. Gap: M3.
- Admin preview: labels, ELO breakdown columns, `+12`/`−8` sign text: **pass**. Outside the checklist: the board page (H1).
- Client: helper used in 5 components + hero-stats special case (L4); rule note `p.intro` after the switchers and before `FilterForm`; accordion picks the ELO panel; panel structure, tfoot, empty note: **pass**. Gap: meta line has no wins/matches (M2).
- Copy: `rankings.elo.*` in vi and en, parity test green (`date` key added beyond the plan, used). T1–T4 searches: pass (no CSS, no hex).
- Not run: browser/Playwright (the lead runs them).

## Unresolved questions
1. M2: extend the public breakdown contract, or amend E8 and the checklist?
2. L6: keep the placement points guide link on ELO lists?

## Re-review (fix round) — 2026-12-09

Range `b1c30cb..cb4098b6` (5 commits, 23 files, +158/−44). Score: **9.2/10**. 0 Critical, 0 High, 0 Medium, 4 Low (new).

### Fix verification
- **H1 fixed.** The board page passes `snapshot.method` to `RankingBoardStats` and `RankingBoardTable`. The table uses ELO titles ("Điểm ELO", "Điểm ELO kỳ trước", "Số trận") and hands `method` to `SnapshotBreakdownTable`. The stats hide the expiring-points card for ELO and widen the other three cards (lg 8). `BoardSummary.expiredPoints` is now `number | null`, and its only consumer handles null (`?? undefined`). Two browser cases were added, ELO and PLACEMENT (not run here).
- **H2 fixed as decided.** `findPreviousSnapshot(client, snapshot, { sameMethod })` is additive: the option defaults to off, and so does a missing `method`. Summary and rows select `method` and pass `sameMethod: true`. `ranking-snapshot-publish.service.ts` is unchanged, so the `changedPlayerIds` cache diff stays any-method. The e2e covers ELO → PLACEMENT → ELO for both the any-method and same-method lookups, plus the rows' `previousPoints`.
- **M1 fixed.** The worker PLACEMENT build calls `loadPreviousRanks(…, 'PLACEMENT')`. Legacy lists are unaffected because every old snapshot defaults to PLACEMENT. The e2e checks that the PLACEMENT draft's `previousRank` comes from the PLACEMENT period.
- **M2 fixed, additive.** `matches?`/`wins?` are optional in `PublicPointsBreakdown`, and the serializer emits them only when both are numbers. PLACEMENT breakdown JSON has no such keys (the ledger has no `wins`), so the PLACEMENT payload shape is unchanged; the `public-rankings` key-set e2e is green. Cached payloads without the keys render no record text. The panel meta line appends `{wins} thắng / {matches} trận`.
- **M3 fixed.** A `useEffect` on `competitorKind` drops `method` from ELO to PLACEMENT when the kind becomes DOUBLES.
- **Hidden `unitTableEnabled` item:** correct. Only one `Form.Item name="unitTableEnabled"` is mounted at a time (ELO branch or unit block). antd's default `preserve` keeps the value, and browser line 86 asserts that an ELO save of a unit-table list sends `false`.
- **L3/L4/L5/L6 fixed:** `scoreInline` (PLACEMENT still lowercases `r.points`); a `placementScore` override, so the hero keeps `t.profile.points` for PLACEMENT; code-unit `cmp` replaces `localeCompare`; the guide link and `snapshotNote` are hidden on ELO lists. L1/L2 were accepted.

### PLACEMENT regression check
- Summary for PLACEMENT: `expiredPoints` uses the same aggregate, now gated on `previous && method === 'PLACEMENT'`. For lists that never used ELO the previous period is the same snapshot, so values are identical. For a list with an ELO period in between, the window now starts at the last PLACEMENT period, which is more correct.
- Publish cache refresh: no change. Public labels and hero text for PLACEMENT give the same strings as before.

### Tests run (`kamito_tt_w1p36c_test`, verified via `db:print-target`)
- API e2e: ranking-elo-method, public-rankings-elo, public-rankings, ranking-admin-snapshots, ranking-snapshot-immutability, public-ranking-payload, ranking-unit-table: **56/56**.
- ranking-engine 89/89. Client vitest 486/486 (with test.env for REDIS_URL). Typecheck of api, admin, client, worker, engine and shared is green. ESLint on the touched dirs is clean.
- Not run: admin browser .mjs and client Playwright (the lead runs them).

### New Low findings
- **N1** `player-current-ranks` text for ELO is now "1.516 Điểm ELO" and, in EN, "1,516 Rating": a capital letter mid-sentence. Before this round the EN text was "1,516 rating". Fix: add `rankings.elo.scoreInline` keys ("điểm ELO" / "rating") and have `scoreInline` read them.
- **N2** EN `elo.record` "{wins} wins / {matches} matches" reads "1 wins / 1 matches". Fix: a neutral form such as "W {wins} / {matches}", or plural handling.
- **N3** `loadPreviousUnitRanks` (`apps/worker/src/ranking/load-unit-contributions.ts:65`) still takes the newest published snapshot of any method. After ELO → PLACEMENT with the unit table re-enabled, every unit shows as new for one period. This matches the existing behaviour after a PLACEMENT period with the unit table off, so it is informational. A one-line method filter would fix it if wanted.
- **N4** The browser test at `ranking-elo-method.browser.mjs:191` is titled "…sends unitTableEnabled=false…" but asserts `writes.length === 0` (it never saves). It should be renamed or given a save step. Side effect worth knowing: ELO then Đôi leaves the unit switch off, because choosing ELO cleared it. `ranking-elo-method.e2e-spec.ts` is now 204 lines (a test file, slightly over 200).

### Verdict
**READY.** N1–N4 are optional polish.
