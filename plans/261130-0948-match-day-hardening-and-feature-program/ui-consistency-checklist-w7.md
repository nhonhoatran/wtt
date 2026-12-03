# UI-consistency checklist — W7 team events: team entries and rosters, ties of rubbers, line-ups, team standings and brackets, public team pages (P33, P34)

Snapshot read 2026-12-03 at `464cd60` (finding-patterns, joining this plan's process). No W7 phase file existed yet. The planner is detailing P31–P34 in parallel, so the sections are named by surface. Lines that depend on a scope the planner may change are marked **[scope]**. If this file and the code disagree, the code wins: work the line out again.
Bounds and themes are as in W5/W6 and were not re-counted. Admin = `apps/admin` + `@kamito/ui-tokens`, `@kamito/shared`. Its theme is `buildAntdTheme()`; values go through `theme.useToken()` and antd preset colour names. Client = `apps/client`. Its theme is the `@kamito/ui-tokens` tokens.css + global.css, with CSS-module px literals on a spacing base of 4. No `DESIGN.md`, no dark mode.
Levels follow the decisions order: 1 as asked · 3 the page named · 4 shared piece/theme · 6 majority · 7 the reference this phase chose. W6 counts are cited as `W6 O#`. This file's searches `[T#]` are listed at the end. Each search found the reference's own use first.
**References chosen (level 7; nobody named one):**
- team entries → the hub "Danh sách đăng ký" tab (entries-tab, entry-table, entry-columns, add-entry-form);
- roster rows → registration-questions-field (the admin's one editable list of rows);
- team format → "Luật vòng bảng" in sub-event-format-fields (the one rule field shown only for some sub-events);
- tie → the score drawer (match-score-drawer, match-drawer-body/header, match-versus-panel) and results-match-columns;
- public → the match page `matches/[matchNo]`, `players/[subEventCode]` with `EntryTable`, and the shared side helpers `sideName`/`sideClubs`/`SidePlayers`.

## Blocking (gaps outside UI — owners named; the UI lines below still stand)
1. **No team anywhere.**
   - `CompetitorKind` is `SINGLES | DOUBLES` (tournament-catalog.prisma:65) and `CompetitorType` is `PLAYER | PAIR` (players-and-entries.prisma:81, "TEAM is added later").
   - The admin types repeat both: discipline-form.tsx:11, sub-event-labels.ts:19, entry-labels.ts:11/35, ranking-rules-state.ts:3. So do the shared types: entry-eligibility.ts:5, public-event-contract.ts:78, public-account-views.ts:91, public-ranking-contract.ts:12.
   - Owner: P31.
2. **`PublicSide` has no team name** (public-bracket-contract.ts:22: `seed`, `quota`, `players[]`). Without a `team: { code, name, nameEn } | null` on it, every public surface prints the whole roster joined by " / " (side-name.ts:5). Owner: P31/P32 contracts.
3. **No tie↔rubber link on any payload.**
   - Missing from: `MatchListItem`, `MatchDetail` (match-types.ts), `ScheduleMatch`, `PublicMatchDetail`.
   - The UI needs:
     - a tie: `rubbers[]` (no, letters, players, status, games, score) and `lineups` (letter → player) per side;
     - a rubber: `tie: { id, matchNo, score1, score2 } | null`.
   - `MatchStatus` is `SCHEDULED | LIVE | OFFICIAL` (match-types.ts:3). A rubber left unplayed once the tie is decided needs a state the UI can name. Owner: P32.
4. **Writes with nothing to call:** roster add/remove/captain, line-up save per tie, a roster lookup scoped to one team (for line-up selects). Owner: P32.
5. Not blocking, P32's own:
   - Ranking lists, ranking rules and `use-ranking-rules-matrix` know only SINGLES/DOUBLES (`KINDS`, :13). Team sub-events get no ranking unless Q3 says otherwise.
   - `nextOnTable` (results-workspace.tsx:75) must return the tie's next rubber, or the drawer jumps to another table's match.

## (A) Discipline kind — admin /disciplines, P33
Against discipline-form.tsx (71 lines) and discipline-list.tsx (level 3).
- [ ] `COMPETITOR_KIND_LABELS` gets `TEAM: 'Đồng đội'`. Its `Record<…>` type turns any missing label into a compile error. Field label "Đơn hay đôi" (:43) → "Đơn, đôi hay đồng đội"; required text → "Chọn đơn, đôi hoặc đồng đội"; list column and filter "Đơn / đôi" (:34, :48) → "Đơn / đôi / đồng đội". Level 4.
- [ ] **ranking keeps two kinds.** `COMPETITOR_KIND_OPTIONS/LABELS` are re-exported by ranking-labels.ts into 4 ranking files [T1]:
  - the rules toolbar `Segmented`;
  - the validity card;
  - the ranking-list form `Radio.Group`;
  - the ranking-list list filter.

  Give ranking its own `RANKING_KIND_OPTIONS` (SINGLES/DOUBLES) in ranking-labels.ts, so "Đồng đội" does not appear there (Q3).
- [ ] seed rows [scope]: `MT` "Đồng đội nam" / "Men's Teams", `WT` "Đồng đội nữ" / "Women's Teams", `XT` "Đồng đội nam nữ" / "Mixed Teams", written like `MS`… `XD` (seed-config-defaults.ts:14-18; codes as WTT, researcher report :163).

## (B) Every "doubles ? pair : player" switch becomes one map — admin, client, shared
7 binary ternaries in 7 files [T2]. With TEAM added, each would print "VĐV" for a team.
- [ ] admin: replace `entryUnit` (sub-event-labels.ts:52; read by entries-tab:87, entry-table:83, sub-event-columns:90) with an `ENTRY_UNIT_LABELS: Record<CompetitorKind, string>` = VĐV / cặp / đội. Add an `ENTRY_NAME_TITLES` map = VĐV / Cặp / Đội for entry-columns.tsx:40 and the standings header (G). Label `Record`s are the majority way (W6 O6: 10 maps against 1 ternary); level 6.
- [ ] client: `entriesTeams` "{n} đội" / "{n} teams" beside `entriesSingles/Doubles` (vi.json:229-230). It is picked by kind in sub-event-cards.tsx:33 and groups/[subEventCode]/page.tsx:62, through one small helper, not a nested ternary.
- [ ] `needsPartner` (registration-form-state.ts:58) and `expectedCount` (entry-eligibility.ts:89) stay correct only if TEAM sub-events never reach them: Q2 (no online registration, no Excel import for teams).

## (C) Team format on the sub-event — admin sub-event modal, P33
Against sub-event-format-fields.tsx (55 lines) and sub-event-edit-modal.tsx (129; level 3).
- [ ] field "Thể thức đồng đội", shown only when the discipline is TEAM. It is written like "Luật vòng bảng": a conditional `Form.Item` with a `Select`, placed after "Thể thức trận" (:42-52). Options are the presets (Q2). Each label says the rubbers and the order, e.g. "5 trận đơn (A-X, B-Y, C-Z, A-Y, B-X)", "4 đơn 1 đôi", "3 trận: đôi, đơn, đơn".
- [ ] locked with the other rule fields: `disabled={readOnly}`, and the name added to the `resetFields([...])` list (:49). It takes no switch of its own. Level 3.
- [ ] "Thể thức trận" keeps its meaning (each rubber's format). For TEAM it gets `extra="Áp dụng cho từng trận trong trận đồng đội."`.
- [ ] TEAM hides `SubEventRankingField` (Q3) and the fee `extra` adds "mỗi đội với nội dung đồng đội" [scope: fee for teams].
- [ ] roster limits [scope, if per sub-event]: "Số VĐV tối thiểu mỗi đội" / "Số VĐV tối đa mỗi đội". They are written like "Số lượng tối đa": `InputNumber min={1} precision={0} style={{ width: '100%' }}` (:115-117).
- [ ] list: `subEventFormatNotes` (sub-event-labels.ts:38) adds the preset's short name as one more note line, like "Có tranh hạng Ba".

## (D) Team entries and roster — admin "Danh sách đăng ký", P33
Against entries-tab (146), entry-table (104), entry-columns (122), add-entry-form (116) (level 7).
- [ ] add panel: same `Card size="small"`, with its title from the unit map ("Thêm đội vào {code}", entries-tab.tsx:93) and the same Esc/"Đóng (Esc)". For TEAM the form is:
  - `Input` "Tên đội" (`aria-label="Tên đội"`, `autoFocus`, `maxLength`);
  - optional `Input` "CLB";
  - a primary button "Thêm đội" with `PlusOutlined`, disabled until there is a name.

  Write it in its own file (Q1). add-entry-form's two-slot player logic does not apply.
- [ ] after a team is added, its roster dialog opens [Q2 default]. The roster is not typed into the add panel.
- [ ] table:
  - name column titled "Đội" (map in B);
  - cell = team name, plus one secondary line `{n} VĐV · Đội trưởng {name}`, written like the player code/year line (`Typography.Text type="secondary"`, :47);
  - CLB column = the team's club;
  - "Điểm xếp hạng" hidden for TEAM (no ranking, Q3).

  Seed, stage, status, notes, row selection and bulk bar are unchanged.
- [ ] row action: `Button size="small"` "Thành viên" beside "Rút"/"Khôi phục" in "Thao tác" (:100-118), for `canUpdate`.
- [ ] roster dialog: `Modal title="Thành viên · {team}" destroyOnHidden`, with one "Đóng" button. Modals are the hub's editing container in 25 files against 2 entity drawers [T3, W6 O8]; level 6. Each add/remove/captain is its own write: `message.success` / `message.error(ApiError.message)`, warnings via `showWarnings`, which is the entry row actions' style (entry-table.tsx:93).
- [ ] roster rows, written like registration-questions-field (level 7):
  - a numbered row, `{n}.` secondary;
  - name + code · birth year;
  - a danger `CloseOutlined` text button with `aria-label="Bỏ khỏi đội: {name}"`.

  Captain: a `Tag` "Đội trưởng" on that row, and a `type="link"` "Đặt làm đội trưởng" on the others. No convention (no radio-in-row anywhere [T4]).
- [ ] adding a member: the shared `PlayerLookupSelect` (3 files [T5]; level 4), with:
  - `gender={genderForRule(...)}`;
  - `excludeIds` = current members;
  - its `onCreateNew` + the gender `Radio.Group` exactly as add-entry-form.tsx:52-62/99-112.

  A refused add (gender/age) is shown through `AddEntryFeedbackText` with the override reason when `canOverride` (level 4) [scope].
- [ ] a member who already played a rubber: remove is disabled, with the reason in a `Tooltip` (7 sites in 6 files, W6 O4; level 6).
- [ ] not copied: the two-slot `Slots` state and "VĐV 1/VĐV 2" placeholders. There is no team list resource like `/pairs` (Q2).

## (E) The tie in the score drawer — admin results, P33
Against match-score-drawer + match-drawer-body (187 lines) + match-drawer-header + match-versus-panel (level 7).
- [ ] one drawer: `MatchScoreDrawer` renders a tie body for a tie and `MatchDrawerBody` otherwise. No tie code goes into match-drawer-body (187 → over 200). New file (Q1).
- [ ] header: `MatchDrawerHeader` as is: "Trận #{n}", status tag, sub-event tag, round/group tag, `matchInfoLine`, `MatchUmpireField` (the umpire is set per tie, Q3).
- [ ] versus: `MatchVersusPanel` with team names and rubbers won. Its fixed caption "Tự động tính theo các ván hợp lệ" (:41) becomes a prop; for a tie it reads "Tính theo số trận thắng". Level 3.
- [ ] line-ups: two columns, side by side like the versus sides. Each order letter is an antd `Tag` (no colour) + `Select` of that team's roster, `aria-label="{letter} · {team}"`; a doubles rubber picks two.
  - Save: primary "Lưu thứ tự thi đấu" → `message.success('Đã lưu thứ tự thi đấu')`.
  - Once the first rubber starts it becomes text, as score inputs give way to `MatchOfficialResult` (:149-155).
  - Shown to `matches.update` holders only; others see text.
- [ ] rubbers: `Table size="small"` with columns "Trận" (1…n) · letters "A – X" · players of each side · status `Tag` (`MATCH_STATUS_COLORS/LABELS`, level 4) · score `matchScoreText` · the row button exactly as `RowActions` ("Nhập" `EditOutlined` / "Xem" `EyeOutlined`, results-match-columns.tsx:36-49; level 3). The button opens the rubber in the same drawer through `?match={rubberId}` (results-workspace.tsx:16-38).
- [ ] before both line-ups are saved: one `Alert type="info" showIcon` "Nhập thứ tự thi đấu của hai đội trước khi nhập tỷ số". It is written like "Trận chưa đủ hai bên nên chưa nhập được tỷ số" (match-drawer-body.tsx:146); level 3.
- [ ] rubber drawer: `MatchDrawerBody` unchanged, plus one line in the header: `Button type="link"` "← Trận đồng đội #{tieNo} · {A} {s1}–{s2} {B}", which opens the tie. No other change.
- [ ] a decided tie's unplayed rubbers [scope: engine stops at a majority]: tag "Không thi đấu", no button. The tie has no confirm button; it becomes OFFICIAL from its rubbers [scope].

## (F) Results list — admin, P33
Against results-match-columns.tsx + results-filters.tsx (level 3).
- [ ] rows are ties, not rubbers [Q2 default]. Sides show team names through `sideName` (it reads `displayName`, so no edit). "Tỷ số" = rubbers won, via `matchScoreText`. The phone summary column is unchanged.
- [ ] the umpire's list (W6) shows his ties. Opening one shows the rubbers (E).
- [ ] filters unchanged. "Trận kế tiếp" tag logic is per tie.

## (G) Team standings and bracket — admin "Bốc thăm" tab, P33
Against `standingsColumns` (group-standings-columns.tsx, 40 lines; used by group-card and best-placed-card [T6]; level 4).
- [ ] the name column title comes from `ENTRY_NAME_TITLES` (B) instead of the literal "VĐV" (:26), passed by both callers.
- [ ] TEAM adds one column "Trận con" (rubbers won-lost) after "Thắng-Thua", through the existing `afterName`-style optional columns, not a second table [scope: the tie-break order P32 sets]. "Trận" = ties played.
- [ ] bracket: `BracketCellButton` prints `cell.label`. Team names come through with no change; `[seed]` stays.
- [ ] `MatchBody` (schedule grid cell, table board) shows the tie as one match with team names. No rubber lines (Q3).

## (H) Scheduling a tie — admin "Lịch thi đấu" and "Bàn", P33 [scope]
- [ ] a tie is one schedule item (one cell, one `matchNo`); its rubbers are never scheduled one by one. The length comes from the API's estimate [P32].
- [ ] one tie on one table [Q3 default]. Two tables per tie is not drawn.
- [ ] W6 umpire per table and session covers the tie. The drawer field sits on the tie header; rubbers take it [Q3].

## (I) Audit log labels — admin, P33
- [ ] new codes in `AUDIT_ACTION_LABELS` (audit-log-labels.ts, 70 entries [T7]), verb + noun like `match.umpire.set` "Phân trọng tài trận": "Thêm VĐV vào đội", "Bỏ VĐV khỏi đội", "Đổi đội trưởng", "Lưu thứ tự thi đấu". Entity stays `Entry` / `Match`, unless P32 adds a `Team` entity → "Đội". Level 3.

## (J) Team names on every public surface — client shared side helpers, P34
Against `sideName`/`sideClubs` (side-name.ts) and `SidePlayers` (side-players.tsx): 33 calls in 17 files [T8]; level 4.
- [ ] change the three helpers only. For a side with `team`:
  - `sideName` → team name;
  - `SidePlayers` → team name, linked to the team page (L) with `styles.inlineLink`;
  - `sideClubs` → team club or "".

  The 17 callers are not edited (bracket cell, champion, standings, match card/table/path/summary/sidebar, entry table, results strip, schedule, venue board, player results).
- [ ] scoreboard: `MatchScoreboard` draws `side.players.slice(0, 2)` avatars (:28). For a team it draws one `InitialsAvatar` of the team name.
- [ ] copy through the dictionaries only (vi.json + en.json). Nothing hard-coded.

## (K) Public tie page — `matches/[matchNo]`, P34
Against the match page (106 lines) and its pieces (level 3).
- [ ] same page, same holders: crumbs `<nav>` + `StatusPill`, eyebrow, `h1.page-title` "Trận {n} · {sub-event} · {stage}", `AutoRefresh`, `MatchScoreboard`, `MatchMetaRow`, `.layout` main + `MatchSidebar`.
- [ ] main, in place of `MatchScoreTable`: `h2.section-title` "Các trận", then one table:
  - written with `match-score-table.module.css` (3 importers [T9]), inside `ScrollRegion` (10 files) with a visually hidden `<caption>`;
  - columns: Trận · {A side} letters + players · score (rubber games total, the games line as match-table.tsx:77) · {B side} · status `StatusPill`;
  - each row links to the rubber's own match page (`/matches/{rubberNo}`, Q3).
- [ ] line-ups: `h2.section-title` "Thứ tự thi đấu", two `<dl>` (letter → player link), written like `MatchMetaRow`'s `<dl>`. Hidden until the tie starts (Q3).
- [ ] rubber page: the same page component. Its `back` link (:58-60) goes to the tie ("← Trận đồng đội {n}") instead of the draw/group. `MatchScoreTable` stays.
- [ ] sidebar neighbours: other ties of the round/group, unchanged logic.

## (L) Public team page and lists — client, P34 [scope Q2]
- [ ] route `/[locale]/events/[slug]/teams/[teamCode]`, written like `players/[subEventCode]`:
  - `EventShell active="players"`, `eventPageMetadata`;
  - `h2.section-title` "{team} · {sub-event}", club line;
  - roster table via the shared table module ("#" · "VĐV" with profile links · "CLB");
  - `h2` "Các trận đồng đội" with the shared `MatchTable`;
  - `EmptyState` when empty (22 files [T10]; level 4).
- [ ] `players/[subEventCode]` for TEAM: rows are teams. The name links to the team page and the roster is one secondary line under it, as standings write the club (`.club`). Count text "{n} đội". The tab label stays "Vận động viên" (Q4).
- [ ] public standings: the `t.player` header (standings-row-cells.tsx:24) is chosen by kind ("Đội"/"Team"). The same extra rubbers column as (G).
- [ ] player profile: a rubber row shows opponent and partner as today, plus one `.sub` line "Đội: {team}". It never uses the `partner` label "Đồng đội:" (vi.json:435), which means doubles partner (Q4).
- [ ] values: new CSS only through tokens (`var(--…)`), on the base of 4. Order letters use the seed-chip bundle:
  - `--radius-button`, `--color-surface-muted`, `--color-text-muted`, 11px / 600;
  - it exists by copy in group-standings, bracket-cell and match-table [T11] (Q1); match-scoreboard's `.seed` is a different bundle (`--color-surface`, `--color-data`, 700, uppercase) and is not one of the copies;
  - do not copy group-standings' `margin-right: 6px` (off the base; nearest 4 or 8).
- [ ] not copied: the roster joined by " / " as a name, `slice(0, 2)` avatars for teams, `MatchScoreTable` on the tie.

## Searches (apps/admin/src, apps/client/src, packages as stated)
- **T1** `COMPETITOR_KIND_|competitorKind|'DOUBLES'|'PAIR'` (admin, client, shared) → labels/options defined in discipline-form.tsx, read in 6 files (discipline list + 4 ranking files via ranking-labels re-export + ranking-list form/list).
- **T2** binary kind ternaries `=== 'DOUBLES' ?` / `isDoubles` / `needsPartner` → 7 sites in 7 files (sub-event-labels:52, entry-columns:40, entry-labels:67 → add-entry-form, client sub-event-cards:33, groups page:62, registration-form-state:58, shared entry-eligibility:89).
- **T3** `<Drawer\b|expandable=|<Modal\b` (admin) → Drawer 5 files (layout, player-in-event, score drawer, phone filters, contact messages; entity drawers 2, each with its own `DRAWER_WIDTH = 'min(720px, 100vw)'`); expandable 3 (ranking board, snapshot, audit log); Modal 25 files.
- **T4** `<Form.List` (admin) → 0. The editable-rows precedent is registration-questions-field.tsx (105 lines; numbered rows, ↑/↓/✕ text buttons with `aria-label`, `PlusOutlined` add, "Đã đủ …" cap). No radio-per-row picker anywhere.
- **T5** `<PlayerLookupSelect` → 3 files (add-entry-form, manual-points-form, player-merge-modal).
- **T6** `standingsColumns` → defined group-standings-columns.tsx, used by group-card and best-placed-card.
- **T7** audit-log-labels.ts → 70 action/entity lines; entity labels 8 (no Team/Pair).
- **T8** (client) `sideName\(|<SidePlayers|sideClubs\(` → 33 in 17 files.
- **T9** (client) `match-score-table.module.css` importers → 3 (match-score-table, entry-table, ranking-points-by-round-table); `<ScrollRegion` 10 files; `<table` 13 files.
- **T10** (client) `<EmptyState` → 22 files.
- **T11** (client) `.seed {` → 4 CSS modules. Three share the radius/surface/size bundle (`--radius-button`, `--color-surface-muted`, `--color-text-muted`, 11px / 600): group-standings, bracket-cell and match-table; margins differ (group-standings `margin-right: 6px`, the other two none). match-scoreboard's `.seed` is not part of the bundle (`--color-surface`, `--color-data`, 700, uppercase, `margin-bottom: 4px`). The P34b tie module (`tie-rubbers-table.module.css`) is the fourth copy of the bundle (corrected after P34b review).
- **T12** (repo) `TEAM|[Đđ]ồng đội|isTeam|teamName`, then `lượt|đội hình|thứ tự ra sân|\bđội\b` → in code and copy:
  - "Đồng đội" means the **doubles partner**: admin 3 (online-registration-labels ×2, registration-partner-review), client vi.json 8 (registration form + profile "Đồng đội:");
  - team events appear only in the roadmap/plan as "đồng đội";
  - "Lượt {n}" is the **group round** (draw-labels.ts:88-92, vi.json:42-44), plus "lượt đăng ký"/"lượt import";
  - "đội", "đội hình" and "thứ tự thi đấu" are unused.

## Questions for the lead
**Wait on a person**
- **Q1 (new components and extractions, one answer; a no = written inside the existing page the way the project writes it now)**
  - admin `pages/event-hub/add-team-entry-form.tsx` (D). No = a TEAM branch inside add-entry-form.tsx (116 → about 160).
  - admin `pages/event-hub/team-roster-modal.tsx` (D). No = inside entry-table.tsx (104 → over 200).
  - admin `pages/results/tie-drawer-body.tsx` + `tie-lineup-editor.tsx` + `tie-rubbers-table.tsx` (E). No = inside match-drawer-body.tsx (187 → far over 200), so a no is not workable.
  - shared `team-format-presets.ts` in `@kamito/shared` (C, if Q2 takes code presets).
  - client `components/matches/tie-rubbers-table.tsx`, `tie-lineups.tsx`, `components/teams/team-roster-table.tsx`, and the team route (K, L).
  - client extraction: one shared `.chip` class for the seed/letter chip (3 copies today [T11]) in global.css. No = the tie module writes the fourth copy, with margins on the base.
- **Q2 (placement the request leaves open; default in brackets)**
  - Team formats: [code presets in `@kamito/shared`, picked per sub-event] / a catalog resource like "Thể thức trận" (list + form + default).
  - Roster editing: [a modal from the entry row] / a drawer at the shared drawer width / an expandable row.
  - Teams as their own admin list like `/pairs`: [no].
  - Results list: [ties only; rubbers inside the tie drawer] / rubbers as rows with the tie on a sub-line.
  - Line-up entry: [inside the tie drawer] / a separate modal from the schedule cell.
  - Public team page: [yes, `/events/[slug]/teams/[teamCode]` under the "Vận động viên" tab] / roster only as a sub-line on the entries list.
  - Online registration and Excel import for team sub-events: [no; teams are added by BTC].
- **Q3 (what the request does not show; default in brackets)**
  - Team ranking points: [none; ranking stays SINGLES/DOUBLES, ranking field hidden for TEAM].
  - Line-ups public: [once the tie starts]. Captain: [optional, one per team].
  - Decided tie: [remaining rubbers not played, tag "Không thi đấu"] / all rubbers played.
  - After a rubber is confirmed the drawer opens: [the tie's next rubber].
  - Umpire: [per tie, rubbers inherit]. One tie on [one table].
  - Rubbers get their own public match page and number: [yes].
  - Rubber lines in `MatchBody` (grid cell, board): [no].
- **Q4 (copy; default in brackets; new words for a person to read)**
  - The kind: ["Đồng đội"] (seeded names "Đồng đội nam/nữ/nam nữ"). The entity: ["Đội"]. Roster: ["Thành viên"]. Captain: ["Đội trưởng"]. Line-up: ["Thứ tự thi đấu"] / "Đội hình".
  - Tie: ["Trận đồng đội"]. Rubber: ["Trận {n}" inside a tie]. **Not "Lượt"**: "Lượt {n}" already names group rounds [T12].
  - Standings rubbers column: ["Trận con"] / "Hiệu số trận".
  - "Đồng đội" already means doubles partner in 11 strings [T12]. Keep those, and never print "Đồng đội:" for a team. Profile line: ["Đội:"].
  - Public "Vận động viên" tab: [unchanged for team sub-events].

**Proposals (answered by the plan's yes; declined = written the project's current way)**
- The kind maps in (B) replace 7 ternaries: the majority way, not a proposal.
- The shared `.chip` class: Q1.

**New copy for a person to read** (vi shown; the client also gets en keys; all new)
| Where | vi | Nearest existing |
|---|---|---|
| A | "Đồng đội" · "Đơn, đôi hay đồng đội" · "Chọn đơn, đôi hoặc đồng đội" · "Đơn / đôi / đồng đội" | "Đơn hay đôi" |
| B | "đội" · "Đội" · "{n} đội" / "{n} teams" | "cặp" · "{n} cặp" |
| C | "Thể thức đồng đội" · preset names · "Áp dụng cho từng trận trong trận đồng đội." · "mỗi đội với nội dung đồng đội" | "Luật vòng bảng" |
| D | "Thêm đội" · "Tên đội" · "Thành viên" · "Thành viên · {team}" · "{n} VĐV · Đội trưởng {name}" · "Đội trưởng" · "Đặt làm đội trưởng" · "Bỏ khỏi đội: {name}" | "Thêm cặp" · "Rút" |
| E | "Thứ tự thi đấu" · "Lưu thứ tự thi đấu" · "Đã lưu thứ tự thi đấu" · "Tính theo số trận thắng" · "Nhập thứ tự thi đấu của hai đội trước khi nhập tỷ số" · "← Trận đồng đội #{n} · …" · "Không thi đấu" · "Trận {n}" | "Tự động tính theo các ván hợp lệ" |
| G | "Trận con" | "Ván" |
| I | "Thêm VĐV vào đội" · "Bỏ VĐV khỏi đội" · "Đổi đội trưởng" · "Lưu thứ tự thi đấu" | "Phân trọng tài trận" |
| K | "Các trận" / "Matches" · "Thứ tự thi đấu" / "Order of play" · "← Trận đồng đội {n}" / "← Team match {n}" · "Tính theo số trận thắng" / "Matches won" | "Bảng điểm" · "← Về nhánh đấu" |
| L | "Đội" / "Team" · "Đội:" / "Team:" · "Các trận đồng đội" / "Team matches" · "Thành viên" / "Members" | "VĐV" · "Đồng đội:" / "Partner:" |

## Cost
- **Project files:** about 38 opened, most of them partially. 2 were plan files (plan.md, the W6 checklist).
- **Searches:** about 25 commands, grouped.
- **Skill files:** 5 read — finding-patterns SKILL, words.md, checklist.md, values SKILL (invoked), and the W6 checklist as the model. The conventions and decisions skills were not re-read; counting and levels follow W6's application of them.
- **Subagents:** none.
- **Not run:** browser harness, screenshots, DB-backed tests.
- **Not read:** the API's match/entry serializers and competition-engine (blocking 1–4 come from the schema, contracts and admin/client types); group-schedule.tsx, admin-bracket-view.tsx, session-grid-cell.tsx, public bracket CSS beyond `.seed`.
- The file totals are estimates.
