# UI verify — P21 player-in-event console + QR check-in (admin)

Checker: separate agent (not the author). Read-only; no code edited. Calibration (planted difference) is the dispatcher's step — not run here.
Code: uncommitted worktree `F:/wtt-wt/p21` (diff + untracked `pages/event-hub/{player-in-event-drawer,player-in-event-rows,use-player-in-event,player-check-in-tag,match-sheet-qr}.ts(x)`).
Checklist: `ui-consistency-checklist-w3.md` §(E) (bound: `apps/admin` + ui-tokens). Spec: `phase-21-…md` (Validation Session 2: check-in per event by `matches.update`; desk checks in by name search; sheet QR → match; no per-player QR, no scanner).
Kind: drawer over a hub page. Family = 3 `<Drawer>` files (match-score-drawer.tsx = reference, contact-message-list.tsx, the new console). Plus the hub header action and the print sheet.

## Differences

```
player-in-event-drawer.tsx against drawer over a hub page (ref match-score-drawer.tsx)
  body padding         :79-80  Drawer keeps antd's default body padding (24) AND the inner Flex adds token.paddingLG (24) = 48 px inset.
                               Reference zeroes the body (match-score-drawer.tsx:91 styles={{ body: { padding: 0 } }}) and pads once inside
                               (match-drawer-body.tsx:134); contact-message-list pads once (default). 2 of 2 others = 24. Visible in
                               console-390.png: content 294 of 390 px. No Drawer override in buildAntdTheme. — MEDIUM
  search option label  :70-73  "name · club" (+ " · Đã có mặt"). Spec Key Insights names playerOptionLabel ("CODE – name · club · year").
                               All 5 admin player pickers carry the birth year (3 via PlayerLookupSelect/playerOptionLabel: add-entry-form,
                               manual-points-form, player-merge-modal; 2 via playerSummary). Namesakes at the desk cannot be told apart.
                               The spec's own API shape ({id,name,club,checkedInAt}) blocks it: event-player-search.query.ts:24 must also
                               select code + birthYear. "Đã có mặt" suffix: new, no precedent; harmless — lead's call. — MEDIUM (level 1, spec)
  picked-player label  :75,86  With ?player= (or after a 404/error) the Select value has no option until the overview loads -> antd shows
                               the raw player UUID; on 404/error it stays. Once loaded the fallback label is name only, while a search hit
                               shows "name · club": two labels for one option. — MINOR (rendering not seen; read from code)
  search empty text    :91     While debouncing/fetching, notFoundContent already says "Không có VĐV nào trong giải khớp tên này".
                               PlayerLookupSelect shows <Spin> while fetching (player-lookup-select.tsx:88) and allowClear. — MINOR
  body gap             :80     gap token.marginLG (24); reference body writes gap="middle" (16) (match-drawer-body.tsx:134). On the antd
                               scale, differs from the reference. — MINOR
  hub data after acts  :59     Actions refresh only the console's key. The same writes on their home pages reload the page and counts
                               (entry-table.tsx:42-47 reload + onCountsChanged; draw-panel refresh). Tab behind the drawer and header
                               "N lượt đăng ký" stay stale until their own refetch. Beyond the checklist line (which asked only for the
                               console refetch). — MINOR

player-in-event-drawer.tsx:44 + draw-entry-action-modal.tsx:46-47,124 (reused modal, opened from the console)
  replace radio        A bracket slot opens mode 'cell' with positions: [] -> taken set empty -> if the user switches the radio to
                       "Thay VĐV", the candidate list includes entries already in the bracket, under the help text "Chỉ hiện đăng ký
                       đang tham gia và chưa có trong nhánh." The bracket's own use passes real positions (draw-panel.tsx:148).
                       Either hide the radio from the console or pass the draw's positions. — MEDIUM

player-in-event-rows.tsx against results/pending rows + entry columns
  entry stage          :78     plain text; entry-columns.tsx:75 writes stage as a Tag (purple for QUALIFYING). A qualifying entry loses
                               its marker here. — MINOR
  unscheduled match    :56-57  "Chưa xếp bàn · Chưa xếp giờ"; results rows write "Chưa xếp lịch" when neither, "—" for one
                               (results-match-columns.tsx:22-23,60); dashboard "Chưa xếp bàn" (pending-matches-table.tsx:52). — MINOR
  group landmark       :26     role="group" + aria-label repeating the visible h5; 0 other uses in admin. aria-labelledby or dropping
                               the role would avoid the double name. New, not wrong. — LOW

match-sheets-print-page.tsx / match-sheet-qr.tsx against the print sheet's own rule (module :1 "every size is a named property here")
  header row           print-page.tsx:62  new layout as an inline style object in TSX; every other sheet rule is a class in
                               match-sheets-print.module.css. — MINOR
  QR values            qr.tsx:15,19-21     size={64} px literal and color="#000"/bgColor="#fff" literals; the module names
                               --sheet-ink/--sheet-paper (:14-15) and sizes in mm. Colours as SVG attributes may need literals — say so in
                               the comment, or set fill via the module. Size could be a named constant next to the sheet sizes. — MINOR
```

Matches the checklist (no report): header action (default + icon, gated matches.list, wraps via PageHeader Flex wrap); Drawer width/destroyOnHidden/title; Title level 4 + secondary line (= MatchDrawerHeader); groups in order entries → slots → open matches; Rút = ConfirmActionButton with entry-columns copy + danger + small; Rút khỏi nhánh / bảng via DrawEntryActionModal (withdraw default; group-member mode); Xử thua WO = Link+Button small to resultsLink (family pattern, pending-matches-table.tsx:87); status tags through ENTRY_STATUS_LABELS / DRAW_STATUS_* / MATCH_STATUS_*; check-in Tag green "Đã có mặt" / default "Chưa điểm danh"; check-in via useApiMutation successText + invalidate; Skeleton / Result error + "Thử lại" / Empty; values through token; QR via antd QRCode (no new dep) encoding resultsLink (same construct as amend-scores-modal.tsx:45); QR fits the fixed sheet height (print PNG, browser test :159).

## Implementer notes judged
1. Option label "name · club" (+ "Đã có mặt") — deviation (see above, MEDIUM). Fix = add code + birthYear to the search payload and use playerOptionLabel; keep or drop the check-in suffix by lead decision.
2. Drawer width local copy — accepted: spec allows a local constant with a comment because `pages/results/**` is off-limits. True but settled; P22 (owner of results/**) can export it.
3. "Entry đang…" → "Đăng ký đang…" — correct; matches the admin's word (ENTRY_NOT_FOUND "Không tìm thấy đăng ký", tab "Danh sách đăng ký").

## True, but not this task's
- "entry" still in 4 API messages: entries.service.ts:62 (same file this phase edits) "Khôi phục entry…", entry-bulk-actions.service.ts:38, entry-dtos.ts:37 ×2. Spec scoped only "Entry đang…".
- contact-message-list.tsx: literal width={560}, no destroyOnHidden (checklist "not copied" — not copied, OK).
- Audit label 'event.checkIn' "Điểm danh VĐV" (audit-log-labels.ts:26) also names the undo (present:false); readers rely on the detail diff. Low.

## Whole set (3 drawers)
Width: 2 of 3 'min(720px, 100vw)' (duplicated constant). Effective body inset: score drawer 24, contact 24, console 48 — the console is the one that differs. destroyOnHidden 2 of 3.

## New copy for a person to read
"Bỏ điểm danh", "Có mặt lúc {HH:mm} · {tên}", "Đã ghi nhận có mặt", "Đã bỏ điểm danh", "Đăng ký" / "Vị trí trong nhánh và bảng" / "Trận chưa đấu", "Chưa có đăng ký", "Chưa được bốc thăm", "Không có trận nào đang chờ", "Chưa xếp giờ", "Gõ tên VĐV (ít nhất 2 ký tự)", "Nhập tên để tìm", "Không tìm được, thử lại", "Không có VĐV nào trong giải khớp tên này", "VĐV này không có đăng ký trong giải", "Không tải được thông tin VĐV", QR aria "Mã QR mở trận #N để nhập tỷ số". Nearest existing search copy: "Gõ tên hoặc mã VĐV" / "Không thấy VĐV nào".

## Not evaluated
- A4 PDF (no PDF renderer here); QR scan readability at 64 px with no quiet zone beyond sheet whitespace (needs a phone test).
- Hub header at 390 px with the extra button (screenshots show the drawer over it).
- UUID flash on `?player=` and the search empty-text flash (read from code, not rendered).
- Console-opened DrawEntryActionModal (no screenshot); keyboard/focus order and screen-reader output (not run); contrast: no new pairs beyond antd defaults the family already uses.
- Stylesheets: antd CSS-in-JS + match-sheets-print.module.css only; no unresolved classes.

## Cost
1 drawer + header action + print sheet compared against 2 drawer siblings and the print page. ~24 project files opened, ~28 searches. No sub-agents. Estimates.

**Status:** DONE_WITH_CONCERNS
**Summary:** 3 MEDIUM (double body padding 48 px; search label drops code/birth year vs spec + 5 pickers; console-opened modal lists already-placed entries as replacements), several MINOR (UUID shown in Select, search empty-text flash, gap 24 vs 16, stale hub after actions, stage not a tag, unscheduled wording, print inline style/literals).
**Concerns/Blockers:** Label fix needs API payload change (code, birthYear). PDF and QR scan unverified.
