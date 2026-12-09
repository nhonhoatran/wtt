# UI-consistency checklist — P09b: cách xếp hạng ELO

Snapshot read 2026-12-09 at `main` `b9aecec`. If this file and the code disagree, the code wins.
Sized as regions of existing pages (no new page): admin ranking-list form, admin snapshot preview, client ranking list page + 6 places that print "Điểm". Theme = Ant Design (admin, Vietnamese literals) and `@kamito/ui-tokens` CSS variables, px on a base of 4 (client). **No new CSS**.
Reference (level 7, chosen): admin `ranking-list-unit-table-fields.tsx` (newest conditional block on the same form; `Form.useWatch` used in 18 admin files); client `points-breakdown-panel.tsx` (panel to mirror) and `rankings/[listCode]/units/page.tsx` (rule note `p.intro`, newest ranking page).

## Admin: ranking-list form → new `ranking-list-method-fields.tsx`
- [ ] Position: after "Phân biệt hạng trong vòng bảng", where the unit block mounts today, so the order reads: … "Thời hạn điểm", "Phân biệt hạng…", **"Cách xếp hạng"**, (PLACEMENT → unit block as today | ELO → 2 number fields), "Thứ tự hiển thị". Settled: the unit block is the nearest rule block (level 3 by proximity, 06a/08).
- [ ] "Cách xếp hạng" — `Form.Item` + `Radio.Group options` from `RANKING_METHOD_LABELS` (choice of 2 = Radio, like "Đơn / đôi" and "Cách cộng điểm đơn vị"; 4 resource files use `Radio.Group`). Extra: "ELO tính điểm từ kết quả từng trận đơn. Áp dụng từ bản nháp dựng sau. Kỳ đã công bố giữ nguyên."
- [ ] Doubles list: option ELO `disabled` (Radio option prop), extra appends "Chỉ dùng cho bảng đơn." — watch `competitorKind` with `Form.useWatch` (unit-fields pattern).
- [ ] ELO fields only while ELO (`Form.useWatch('method')`): `InputNumber` "Hệ số K" `min={1} max={100} precision={0}` extra "Mức thay đổi tối đa sau một trận. Mặc định 32."; `InputNumber` "Điểm khởi đầu" `min={100} max={3000} precision={0} suffix="điểm"` extra "Điểm của VĐV chưa có trận nào. Mặc định 1500." — same `InputNumber min precision suffix` writing as "Thời hạn điểm" / "Số VĐV được tính".
- [ ] Switching to ELO: `form.setFieldValue('unitTableEnabled', false)` and hide `RankingListUnitTableFields` (rendered as child only when PLACEMENT) — mirrors the kind→fallback reset already in unit fields.
- [ ] Create `initialValues` add `method: 'PLACEMENT', eloK: 32, eloInitialRating: 1500` (constants from `@kamito/shared`, no literals).
- [ ] 422 on `method` / `unitTableEnabled` lands under the field via existing `CatalogEditPage` mapping; no own toast.
- [ ] PLACEMENT: form identical to today plus one Radio row.

## Admin: snapshot preview (`snapshot-preview-page.tsx` 194 lines — only pass a prop; no new rows)
- [ ] `SnapshotRankTable method={snapshot.method}`: ELO → column "Điểm" → "Điểm ELO", "Số kết quả" → "Số trận"; same alignment/sorters.
- [ ] `SnapshotBreakdownTable method`: ELO → columns "Giải", "Số trận" (`matches`), "Thắng" (`wins`), "Thay đổi" (signed `+12` / `−8`, right), "Điểm sau giải" (`ratingAfter`, right); no "Vòng", no "Hiệu lực". PLACEMENT DOM unchanged.
- [ ] Sign text, not colour only (no new colours).

## Client: labels (helper `apps/client/src/i18n/ranking-score-labels.ts`, like `ranking-stage-label.ts`)
- [ ] One helper `rankingScoreLabels(t, method)` → `{ score: rankings.points | rankings.elo.score, count: rankings.tournaments | rankings.elo.matches }`; used by `ranking-accordion-list.tsx` (head), `ranking-row-summary.tsx` (visually-hidden), `ranking-table.tsx`, `home-top-rankings.tsx`, `player-current-ranks.tsx` (`.toLowerCase()` stays), `player-hero-stats.tsx` (`t.profile.points` → `elo.score` when ELO). No component branches on method by itself (DRY).
- [ ] Method source = `list.method` on the payload (`PublicRankingListInfo`); `RankingTable` gets it from `RankingTopCard` / caller.

## Client: ranking list page (`rankings/[listCode]/page.tsx`)
- [ ] Rule note only for ELO: `<p className={styles.intro}>` with `rankings.elo.rule` (`{initial}`, `{k}` via `format`), placed after `RankingListSwitcher` / view switch, before `FilterForm` — same element and class as the units page rule note (level 3, units page).
- [ ] Panel: `RankingAccordionList` picks `EloBreakdownPanel` when ELO, else `PointsBreakdownPanel` unchanged.

## Client: `elo-breakdown-panel.tsx` (copy of `points-breakdown-panel.tsx` structure)
- [ ] `.panel` → `.panelHead` (`h3.panelTitle` = `rankings.elo.breakdownTitle`, profile link as today) → real `<table className={styles.breakdown}>` + `caption.visually-hidden`.
- [ ] Columns: event (`th scope=row`, `text-link` when slug, meta line `eventTypeCode · {wins}/{matches}` on mobile), tier (`wideCol`), date (`wideCol`, `<time>` of `earnedAt`), change (`pointsCol`, signed via `toLocaleString(locale, { signDisplay: 'exceptZero' })`). `tfoot`: `rankings.elo.current` + `row.points`. No "expiring soon" badge.
- [ ] Empty: `p.note` `rankings.elo.noBreakdown`. Breakdown wire shape = `PublicPointsBreakdown` (no contract change).
- [ ] 390×844 no horizontal scroll (same grid/classes); axe clean.

## Copy
- Keys under `rankings.elo.*` (phase-09b step 10), vi + en; reuse `rankings.event`, `rankings.tier`, `rankings.viewProfile`, `rankings.snapshotNote`.
- [ ] `i18n-keys.test.ts` parity; keys only inside `rankings` (shared with lanes A/D).

## Searches (must return only the listed files after the change)
- **T1** `rankingScoreLabels` → helper + the 6 client components above.
- **T2** `EloBreakdownPanel` → its file + `ranking-accordion-list.tsx`.
- **T3** `RANKING_METHOD_LABELS` in admin → `ranking-list-method-fields.tsx`.
- **T4** new hex colours / px literals / `.module.css` edits in this phase → none.

Not copied from the references: the expiring-soon logic and validity column of `points-breakdown-panel.tsx`; the unit block's kind/fallback reset beyond `unitTableEnabled`.
Cost: ~25 project files opened, ~20 searches; skill files read: `finding-patterns/SKILL.md`, `checklist.md`.
