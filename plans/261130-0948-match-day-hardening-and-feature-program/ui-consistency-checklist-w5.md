# UI-consistency checklist — W5 formats: advance 3–4 per group, best-placed thirds, third-place match (P27, P28, P29)

Snapshot read 2026-12-02 at `6b95b4d` (finding-patterns, joining this plan's process). No W5 phase files existed yet, so phases are named by the outline (27 advance 3–4, 28 best thirds, 29 third-place match). Lines that rest on a scope the planner may change are marked **[scope]**. If this file and the code disagree, the code wins: work the line out again.
Bounds + themes: as W4, re-checked. Admin = `apps/admin` + `@kamito/ui-tokens`, `@kamito/shared`, `@kamito/competition-engine`; theme `buildAntdTheme()`, values through `theme.useToken()`. Client = `apps/client` + its libraries; theme `@kamito/ui-tokens` tokens.css + global.css; derived spacing base 4; no type scale; sizes are px literals in CSS modules. No `DESIGN.md`, no dark mode.
Levels follow the decisions order: 1 as asked · 3 the page named · 4 shared piece/theme · 5 newest · 6 majority · 7 the reference this phase chose. W1–W4 counts are kept, not re-counted; they are cited as `W1 S#` / `W3 T#` / `W4 U#`. Searches `[V#]` are listed at the end. Each search found the reference's own use first.
**Every surface here is a family of one**: one draw wizard, one admin bracket view, one admin standings table (group-card), one client standings table, one client bracket board. Their lines are therefore that page's own way (level 3, named by the request), not counted conventions. The counts below are of the shared pieces and the project-wide copy.

## Blocking (gaps outside UI — owners named; the UI lines below still stand)
1. **A third-place match breaks ranking points for semifinal losers (P29 + ranking engine).** `knockoutStage` takes the entry's last official match by `roundNumber` and returns its round code (packages/ranking-engine/src/stage-reached.ts:25-31). After a third-place match:
   - the winner gets no stage at all (won, and the code is not `F`, so `null`);
   - the loser gets the third-place code, which has no row in the MAIN frame (stage-code-rows.ts:4).
   Both get 0 points instead of SF points [V10]. P29 must either keep `SF` for both or add 3rd/4th stage codes with rules. New codes would be labelled through admin `stageLabel` (ranking-stage-labels.ts:8-19) and client `rankingStageLabel` (ranking-stage-label.ts:5-12), both of which fall back to `roundTitle`/`roundLabel`, and would appear in the admin rules matrix and the public points table (ranking-points-by-round-table.tsx:23-27).
2. **No contract for the third-place match (P29).**
   - `describeRoundCode` is "exact inverse of the three generators" (competition-engine round-codes.ts:37-51), so a new code returns `null` and both apps print it raw.
   - Neither `SideSource` (admin draw-types.ts:127-130) nor `PublicSideSource` (shared public-bracket-contract.ts:7-10) has a loser source.
   - Its round number relative to the final decides the (F) lines.
   P29 adds a parsed round kind plus a `LOSER_OF` source to both types.
3. **No contract for best thirds (P28).** None of these exist today:
   - a cross-group ranking: `GroupsData` (draw-types.ts:181-183) and `PublicGroups` / `PublicGroupStandingRow` (shared public-competition-contract.ts:46-68) carry none;
   - a best-thirds count in `DrawParams`, `DrawSummary` or `DrawPreview.defaults` (draw-types.ts:83-93, 185-205);
   - a source type for a knockout slot that waits for "a best third". `GROUP_PLACE` needs a group (draw-types.ts:130).
   Without them, the (C) and (E) tables and the (D)/(G) placeholder have no source.
4. **Where the third-place option is stored is not decided** (0 hits for third/bronze in apps [V3]). It decides whether (B) is a sub-event switch or a main-draw wizard field (Q2).
5. Not blocking, P27's own: the advance cap 1–2 is hard-coded in 5 places:
   - draw-dtos.ts:14 (zod, "Chỉ hỗ trợ 1 hoặc 2 VĐV đi tiếp");
   - draw-preview.ts:57;
   - group-to-knockout-placement.ts:23-25;
   - tournament-settings.ts:151-160;
   - draw-labels.ts:11-18 [V1].

## (A) Draw wizard "Thông số" + defaults setting — admin, P27/P28
Against the **draw wizard** (draw-wizard.tsx + draw-params-step.tsx, where advance-per-group is edited today: named by the request, level 3). It is a family of one; /settings edits only the defaults, generically (W4 C). Read 2026-12-02.
- [ ] advance options: the existing `Radio.Group options={ADVANCE_PER_GROUP_OPTIONS}` (draw-params-step.tsx:49-52) gains values 3 and 4 in draw-labels.ts:15-18. Each label is written like the two there: words, then "(n)". This is new contents for an existing control, not a second control (rare.md). The control stays a radio group; level 3. `Radio.Group` has 9 uses in 8 files [V7]. Update the comment at :11.
- [ ] best-thirds field **[scope: shown only while advance = 2]**: one more `NUMBER_FIELDS` entry (draw-params-step.tsx:22-27), `InputNumber min={0} precision={0}` with label and `extra`, as the 4 fields there are written (4 of 4 have a label, 3 of 4 an extra; level 3).
  - It is chosen by `paramFieldsFor` from the watched advance value: the wizard's own way of choosing fields (:10-15, level 3). Across admin, conditional fields have no convention: 1 `useWatch` + `&&` (category-form.tsx:39) and 1 `shouldUpdate` (sub-event-format-fields.tsx:44) [V7].
  - It sits right after the advance radio, since it depends on it.
  - `max` = the preview's group count. Starting value 0 (= off) comes from the API, as the other defaults do (:37).
  - Thread it through `DrawParamValues` and `toPreviewBody` (use-draw-preview.ts:120,128) and `formValuesOf` (draw-wizard.tsx:48-54).
  - Write each field's `min` in its own entry, not by extending the ternary at :55.
- [ ] invalid combinations show in the wizard's top `Alert type="error" showIcon` (draw-wizard.tsx:120). "Tiếp tục" and "Bốc thăm" stay disabled while the preview fails (`blocked`, :115). Level 3; inline in 13 of 23 write dialogs (W1 S2). The combinations are: advance ≥ the smallest group, best thirds > number of groups, best thirds with one group. Two traps mean they must be refused in draw-params.service with Vietnamese `invalid(code, message)`, as its 5 refusals are (:44-61, :147):
  - engine `DrawParamsError` messages are English and reach the alert verbatim (draw-errors.ts:24-27 → use-draw-preview.ts:177) [V11];
  - a zod field refusal reaches the wizard only as "Dữ liệu không hợp lệ" (parse-body.ts:13), because the wizard reads `message` and never `errors`.
  Raise the zod cap to 4 and leave combination checks to the service.
- [ ] summary lines: `drawSummaryText` (draw-summary-text.ts:8) and `drawViewSummaryText` (:24) append "{k} hạng 3 tốt nhất" after "{n} đi tiếp mỗi bảng", joined with " · " like every part (:8,12,25,35; level 3). The main draw of a group knockout gets its count (groups × advance + k) from the API (draw-params.service.ts:106-122). If the third-place option is a draw parameter, the MAIN parts add "có tranh hạng Ba".
- [ ] group-knockout main draw: "Nhánh chính lấy người đi tiếp từ vòng bảng nên không cần thông số." (draw-wizard.tsx:125) stays true only with Q2's default. If the third-place option becomes a MAIN parameter, rewrite that line, and keep the seeds step skipped for this draw: the skip is keyed on `paramFieldsFor(...).length === 0` (:67).
- [ ] defaults setting: `draw.defaultAdvancePerGroup` (tournament-settings.ts:151-160) gets `max: 4`, and its description "Chỉ hỗ trợ 1 (nhất bảng) hoặc 2 (nhất và nhì bảng)." is rewritten. The /settings page renders definitions as they stand, so nothing is added there. No best-thirds default setting (Q3).

## (B) Third-place option — admin, P29 [scope: Q2 decides its home]
Against the sub-event edit modal (named as "the format settings", level 3). Its one structural yes/no is "Có vòng loại". Read 2026-12-02.
- [ ] field: `Form.Item name=… label="Có trận tranh hạng Ba" valuePropName="checked"` with `<Switch disabled={readOnly} />`, right after "Có vòng loại" (sub-event-edit-modal.tsx:106-108; level 3). `Switch` 19 uses in 15 files against 1 Checkbox [V7]. It is locked like the other rule fields: add it to `resetFields` (:44), and it falls under `RulesLockedAlert` (:88). The modal is 113 lines and grows by about 3.
- [ ] list: `<Secondary>Có tranh hạng Ba</Secondary>` under "Thể thức", after "Có vòng loại" (sub-event-columns.tsx:62-68; level 3).
- [ ] bulk create: not added. "Có vòng loại" is also edit-only: it sits outside `SubEventFormatFields`, which the bulk modal reuses (bulk-sub-event-modal.tsx:146). Level 3.
- [ ] if Q2 = draw parameter instead: a `Switch` field in `DrawParamsStep` for MAIN, plus (A)'s group-knockout line.

## (C) Group cards + best-thirds card — admin, P27/P28
Against group-card.tsx, the admin's one standings table (level 3). Read 2026-12-02.
- [ ] advance 3–4: nothing new. `Tag color="green"` "Đi tiếp" marks any qualified row (group-card.tsx:93). A best third that qualifies gets the same tag once the API sets `qualified` (Q3).
- [ ] best-thirds card (Q1) **[scope: only if the organizer needs the table]**, rendered by `GroupTablesView` under its grid (group-tables-view.tsx:283-300), published draws with k > 0 only. It is written as GroupCard (level 3):
  - `Card size="small"`, title "Hạng 3 tốt nhất", `extra` secondary "{k} suất đi tiếp";
  - body `Table size="small" pagination={false} scroll={{ x: 'max-content' }}` with group-card's columns in their order (:87-100): Hạng (width 56) · VĐV + tag · **Bảng** · Trận · Thắng-Thua · Ván · Điểm, numbers right-aligned;
  - the gap above it is `token.margin`, the grid's own (:283). No literal.
- [ ] pending: until every group is complete, rows show their rank without a tag, plus a `Typography.Text type="secondary"` line "Chốt khi mọi bảng đấu xong.". That mirrors the group rule: `qualified` needs `complete` (group-standings-calculator.ts:127). With no rows, antd `Empty`, as at :273.
- [ ] cross-group tie: Q3. If it is manual, write it as the group tie today: `Alert type="warning" showIcon` plus a "Phá hòa" `size="small" type="primary"` action (group-card.tsx:73-86), opening a modal written like ManualTiebreakModal.
- [ ] placing: "Đưa người đi tiếp vào nhánh chính" keeps its label and toast (draw-action-bar.tsx:80-88). A refusal (thirds not decided yet) is the API's Vietnamese message shown through `report` → `message.error` (use-draw-call.ts:74-79), as GROUPS_NOT_FINISHED is today (group-qualifier.service.ts:64-65). Level 3.

## (D) Knockout bracket, labels, match lists, score entry — admin, P29 (+P28 placeholder)
Against admin-bracket-view.tsx (the hub's knockout bracket, named, level 3). The labels go through the shared helpers in draw-labels.ts. Read 2026-12-02.
- [ ] round name: `roundTitle` (draw-labels.ts:53-67) returns "Tranh hạng Ba" (as asked) for the new parsed kind. Its 11 call files then need no edit [V2]: bracket column, round-format aria, results "Vòng" column, drawer header tag, schedule body, unscheduled panel, round filter, match sheets, dashboard pending, ranking stage, group schedule. Level 4.
- [ ] placeholders: `sideSourceLabel` (:69-75; 1 file, bracket-layout) gets "Thua #{n}", written like "Thắng #{n}" (:71). A best-third slot reads "Hạng 3 tốt nhất #{k}" (blocking 3). Places 3–4 already read "Hạng 3 bảng A" (:73), so P27 needs nothing here.
- [ ] third-place column: its own column after the final, put last by `buildBracketLayout` whatever its number (bracket-layout.ts:50-53 sorts by number). It is written like every column, which is level 3 (one column per round):
  - strong `roundTitle` plus `RoundFormatSelect`, so BTC can give it its own match format (admin-bracket-view.tsx:93-103);
  - match boxes as at :69-82;
  - never pickable: only first-round cells map to positions (bracket-layout.ts:13).
  Admin draws no connector lines, so nothing needs excluding.
- [ ] match lists, filters, sheets, dashboard: no edits; they read `roundTitle`. The round filter keys options by label (use-round-options.ts:33-43), and the new label is unique.
- [ ] score entry: the shared drawer, nothing new. Its two sentences "người thắng được đưa vào vòng sau" (match-action-bar.tsx:38) and "người thắng vào vòng sau" (match-drawer-body.tsx:98) are already untrue for a final and for group matches: P1.

## (E) Group standings page — client, P27/P28
Against group-standings.tsx + groups/[subEventCode]/page.tsx (named, level 3; the client's one standings table [V12]). Client tables: 12 of 12 files have a visually hidden caption, and 8 of 12 are wrapped in `ScrollRegion` [V5]. Read 2026-12-02.
- [ ] qualifier mark: unchanged mechanism. A `.qualified` row (bold plus a 3px `--color-primary` inset bar, group-standings.module.css:88-95) and a visually hidden " (Đi tiếp)" (group-standings.tsx:47-50), so colour is not the only cue. Below the grid, the legend shows while any row qualifies (page.tsx:75). Best thirds get the same mark (Q3) and need no second legend entry. Advance 3–4 changes nothing.
- [ ] best-thirds table (Q1): a `<section aria-labelledby>` as the **last item of the groups `.grid`** (groups-page.module.css:1-6), like each group (page.tsx:52). The grid's 24px gap and its column width then apply, with no new spacing value.
  - Written with group-standings.module.css's classes: card, navy head with an `h3` title (same level as "Bảng A", group-standings.tsx:24), table with `<caption className="visually-hidden">`, `ScrollRegion`, and `.wide`/`.narrow` for phones (≤640px).
  - One more column, "Bảng", after the name, kept on phones.
  - Rendered only when the sub-event uses best thirds.
- [ ] pending: until every group is complete, rows are unmarked, and a note is set in the page legend's muted style (groups-page.module.css `.legend`). Not shown at all before every group has a 3rd-placed row.
- [ ] copy: new `groups.*` keys in vi.json and en.json. Nothing hard-coded.

## (F) Knockout bracket — client, P29
Against bracket-board.tsx and its column, chips and derivations (named, level 3). Read 2026-12-02.
- [ ] placement (Q2 default): its own `<li>` round.
  - Wide screens: in the final's grid column, below the final. Its own navy `.roundTitle` heading sits at the columns' heading level (`heading` prop, bracket-round-column.tsx:29-30). It is marked `data-third-place`, like `data-champion` (bracket-champion.tsx:21), and draws no connector lines (`.cell::before/::after`, bracket.module.css:78-93).
  - Phones: its own chip after "Chung kết" (one chip per round, bracket-round-chips.tsx).
  - Print: on the sheet with the final.
  - Its CSS goes in its own module (Q1). bracket.module.css is 188 lines, and the champion already has its own module. Spacing comes only from the bracket's custom properties, `--gap` 32 and `--row-gap` 16 (bracket.module.css:9-13). No literal.
- [ ] the final stays the final:
  - `finalMatch` finds the round coded F, not the last round (bracket-derivations.ts:154-158). Otherwise the champion card names the bronze winner.
  - The champion's `selected` compares with the final's number, not `rounds.at(-1)` (bracket-board.tsx:57) [V8].
- [ ] derivations skip the third-place round:
  - `nextMatchByNo`'s positional fallback (bracket-derivations.ts:38-45). Otherwise, if its number precedes F, semifinal winners read "Thắng → Tranh hạng Ba".
  - `printBracketPages`' halving check (print-bracket-pages.ts:11). Otherwise a large draw stops splitting into sheets.
  - The next-round card shows nothing on the final and on the third-place round (bracket-next-round-card.tsx:21-22).
  bracket-derivations.ts is 163 lines and stays under 200.
- [ ] match cell: unchanged `BracketMatchCell` (status pill, scores, detail link). Placeholders come from (G). Semifinals get no "Thua → …" line, and the champion card gets no third place (Q3).

## (G) Labels, match lists, schedules, profiles — client, P29 (+P28 placeholder)
Through the two helpers in i18n/render-bracket-labels.ts. Read 2026-12-02.
- [ ] `roundLabel` (:8-17) returns `t.rounds.THIRD` for the new kind, through the parser like F/SF/QF (:14; level 3). Its 10 call files need no edit [V2]: column, chips, next-round card, match cell, results strip, match card plus player results via `matchStageLabel`, match path, sidebar, summary, ranking stage. Level 4.
- [ ] `sideSourceLabel` (:20-26) returns `t.source.LOSER_OF`, phrased like `WINNER_OF` (vi.json bracket.source; level 3). Its 8 call files need no edit [V2]: bracket cell, match card, path, scoreboard, sidebar, match table, session schedule, venue board. Level 4. The best-third slot gets `t.source.BEST_THIRD` (blocking 3).
- [ ] match path on the third-place match: `sidePath` follows only `WINNER_OF` (bracket-derivations.ts:65-72), so each side shows its "Thua trận #n" source line. Left as is (Q3).
- [ ] player profiles, account my matches, venue board, results strip: no page edits.

## Searches (apps/admin/src or apps/client/src as stated)
- **V1** (repo) `advancePerGroup|advanceCount|qualifiersPerGroup|advancingPerGroup|qualifyPerGroup|perGroup` → 83 hits in 35 files. Admin UI: draw-params-step, draw-summary-text, draw-types, draw-wizard, use-draw-preview. The cap is in 5 places.
- **V2** (apps, not tests) `roundTitle\(|roundLabel\(|sideSourceLabel\(` → admin `roundTitle` 11 call files; admin `sideSourceLabel` 1; client `roundLabel` 10; client `sideSourceLabel` 8.
- **V3** (apps) `Đi tiếp|đi tiếp|Hạng Ba|hạng Ba|hạng ba|Tranh hạng|tranh hạng|hạng 3|Hạng 3|Đồng hạng|Huy chương|third|Third|bronze|Bronze`:
  - "Tranh hạng" / "hạng Ba": 0;
  - "Đi tiếp" tag: admin 1, client key 1;
  - "người đi tiếp": 4 admin UI strings plus 1 audit label;
  - "VĐV đi tiếp": 1 label;
  - "đội đi tiếp": API only, 2.
- **V4** (admin + client ts/tsx/json) place labels `Hạng \${|Hạng {|hạng \${|[Hh]ạng [0-9]|hạng Ba|Hạng Ba` → places 1–2 as words (Nhất/Nhì: draw-labels.ts:73, vi GROUP_PLACE_1/2); places ≥3 as digits in 4 of 4 (draw-labels.ts:73, ranking-stage-labels.ts:12, vi `GROUP_PLACE_N`, vi `rankings.stages.groupPlace`); the word "Ba" 0.
- **V5** (client) `<table\b` 12 files; `<caption className="visually-hidden"` 12/12; `<ScrollRegion` 9 files (8 tables plus the bracket board); `<EmptyState` 22 files.
- **V6** (client) `qualifiedMark|groups\.qualified|\.qualified\b` → 1 component plus the page legend; `qualifiedMark` unused.
- **V7** (admin): `<Radio.Group` 9/8; `<Switch` 19/15; `shouldUpdate` 1 file; `Form.useWatch` 14 files, of which 1 drives a conditional field (category-form); `hasQualifying|Có vòng loại` → modal :44,:106-108, list :66, bulk 0.
- **V8** (client) `finalMatch|championSide|data-champion` → bracket-board.tsx:45,57; bracket-champion.tsx:21.
- **V9** `describeRoundCode` → round-codes.ts:38, draw-labels.ts:54, render-bracket-labels.ts:9.
- **V10** ranking-engine stage-reached.ts:15-31, stage-code-rows.ts:3-7.
- **V11** (competition-engine) `DrawParamsError(` → 39 throws outside tests, all English. Draws service `invalid(|conflict(` → all Vietnamese.
- **V12** (client) `standings|GroupStandings` → 1 component, 1 page.
- **V13** (admin) `vào trận|Người thắng|người thắng|Thắng #|tiến vào|lên vòng` → match-action-bar.tsx:38, match-drawer-body.tsx:98, draw-labels.ts:71.

## Questions for the lead
**Wait on a person**
- **Q1 (new components and extractions, one answer; a no = written inside the page the way the project writes it now)**
  - admin `pages/event-hub/best-thirds-card.tsx` (P28), rendered by group-tables-view. No = written inside group-tables-view.tsx (109 → about 160 lines).
  - admin: extract group-card's standings columns (group-card.tsx:87-100) to `pages/event-hub/group-standings-columns.tsx`, used by group-card and the best-thirds card (2 files). No = the card copies 6 columns.
  - client `components/groups/best-thirds-standings.tsx` (P28), on group-standings.module.css. No = written inside the groups page (78 → about 120 lines).
  - client: extract the row cells of group-standings.tsx:44-66 (rank, name with seed and club, the wide/narrow cells) to `components/groups/standings-row-cells.tsx` (2 files). No = the new table copies them.
  - client `components/bracket/bracket-third-place.module.css` (P29) for the grid placement and the connector exclusion. The `<li>` itself stays `BracketRoundColumn` with a flag. No = the rules go into bracket.module.css, which then passes 200 lines.
- **Q2 (placement the request leaves open; default in brackets)**
  - Third-place option: [a sub-event switch after "Có vòng loại", locked once any draw exists, edit modal only] / a main-draw wizard field (choosable after the groups are drawn; touches (A)'s group-knockout line).
  - Client third-place match: [below the final in the final's column on wide screens; its own chip on phones] / its own column after the champion column.
  - Admin best-thirds card: [under the group cards, full width] / one more card inside the grid.
- **Q3 (what the request does not show; default in brackets)**
  - Advance labels: ["Nhất đến hạng 3 (3)" / "Nhất đến hạng 4 (4)"].
  - Best thirds: [only with 2 per group] / also best runners-up (1 per group) or best fourths (3 per group).
  - Best-thirds count: [typed by BTC, 0 = off, max = number of groups] / a switch that fills the bracket to the next power of two.
  - Groups of different sizes: [the planner's comparison rule, stated in one note line under both tables].
  - Tie among thirds across groups: [broken by the draw's seeded lot, with a note] / a manual rank modal (C).
  - Best-third qualifier mark: [the same "Đi tiếp" as other qualifiers] / a separate mark.
  - Wording: ["Tranh hạng Ba", as asked] / "Tranh hạng 3": the project writes places from 3 up as digits, 4 of 4 [V4].
  - Semifinal loser line "Thua → Tranh hạng Ba" in bracket cells: [no].
  - Third place in the champion card: [no].
  - "(có tranh hạng Ba)" on the public event overview's format line (sub-event-cards.tsx:36-37): [no].
  - Ranking for 3rd/4th (blocking 1): [both semifinal losers keep SF points] / new stage codes with their own rules.
  - Best-thirds default setting: [none].
  - Match path for the third-place match: [the source line only].

**Proposals (answered by the plan's yes; declined = written the project's current way)**
- P1 (copy, admin score drawer): say the winner moves on only when the match feeds a later one. For a final, the third-place match and group matches, say "Kết quả sẽ hiện trên trang giải." (match-action-bar.tsx:38; match-drawer-body.tsx:98, which is 181 lines). Declined = unchanged, as finals read today.

**New copy for a person to read** (vi shown; the client also gets en keys; all new unless marked)
| Where | vi | Nearest existing |
|---|---|---|
| A | "Nhất đến hạng 3 (3)" · "Nhất đến hạng 4 (4)" · "Số suất hạng 3 tốt nhất" (extra "VĐV/cặp đứng thứ 3 có thành tích tốt nhất giữa các bảng được đi tiếp thêm. Để 0 nếu không dùng.") · summary "{k} hạng 3 tốt nhất" · refusals "Số người đi tiếp mỗi bảng phải ít hơn số VĐV của bảng nhỏ nhất." / "Số suất hạng 3 tốt nhất không được nhiều hơn số bảng." · setting "Từ 1 (nhất bảng) đến 4 (nhất đến hạng 4)." | "Nhất bảng (1)"; "Số suất dành cho vòng loại"; "Để 0 nếu miễn phí." |
| B | "Có trận tranh hạng Ba" · list and summary "Có tranh hạng Ba" / "có tranh hạng Ba" | "Có vòng loại" |
| C | "Hạng 3 tốt nhất" · "{k} suất đi tiếp" · column "Bảng" · "Chốt khi mọi bảng đấu xong." · refusal "Chưa xếp được hạng 3 tốt nhất: còn bảng chưa đấu xong." | "Đi tiếp" (reused); "Một số bảng chưa đấu xong" |
| D | "Tranh hạng Ba" (as asked) · "Thua #{n}" · "Hạng 3 tốt nhất #{k}" | "Thắng #{n}" |
| E | "Hạng 3 tốt nhất" / en "Best third-placed" · "Bảng" / "Group" · "Xếp hạng chốt khi tất cả các bảng đấu xong." / "Final once every group has finished." | groups.* phrasing |
| F, G | rounds.THIRD "Tranh hạng Ba" / "Third-place match" · source.LOSER_OF "Thua trận #{matchNo}" / "Loser of match {matchNo}" · source.BEST_THIRD "Hạng 3 tốt nhất #{index}" / "Best third #{index}" | source.WINNER_OF "Thắng trận #{matchNo}" / "Winner of match {matchNo}" |

## Cost
- **Project files:** about 66 opened, most of them partially; 2 were plan files.
- **Searches:** about 38 commands, grouped.
- **Skill files:** 7 read — finding-patterns SKILL, words.md, checklist.md; conventions SKILL, rare.md (sections); values SKILL; decisions SKILL.
- **Subagents:** none.
- **Not run:** the browser harness and screenshots; the skill calls for them only when someone asks to see the page-to-be.
- **Not read:** the API's public group/bracket serializers beyond their field lists, and the auto-schedule ordering of knockout rounds.
- The file totals are estimates.
