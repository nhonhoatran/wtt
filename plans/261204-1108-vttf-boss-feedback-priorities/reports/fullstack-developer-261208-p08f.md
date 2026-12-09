# Phase 08 lane F: club ranking rule options (2026-12-08)

Branch `v8/08f` from main `8fa2cf2`. Migration `20261208140000_add_ranking_unit_rule_options`.

## Delivered
- Per-list options, defaults = old behavior: `unitPairCounting` PER_PLAYER|ONCE_PER_UNIT, `unitKindFallback` false, `unitIncludeHidden` true.
- Engine: `unit-snapshot-builder.ts` (rule options, optional fields), new `unit-pair-counting.ts`, `stintUnitAt` in `unit-table.ts`. ONCE_PER_UNIT: group by entry+unit with 2+ players, higher points wins, tie -> first by name (then id). Weaker partner listed `counted:false` (UI already shows "Không tính"), takes no Top N slot. Partner with other counted entries keeps those points.
- Kind fallback: only when entry unit exists but fails the kind filter; uses stint unit of filtered kind at earnedAt. Hidden: unit with isActive=false treated unattributed (counts in `unattributed`).
- Worker: loader selects entryId, isActive, loads all stints when fallback on; processor passes player names and the full rule; snapshot freezes 3 new columns.
- API: DTO fields (zod enum/boolean), public contract adds `unitKind`, `pairCounting`, `kindFallback`, `includeHidden`; `public-rankings/unit-rule-resolver.ts`.
- Admin: form fields only when unit table on (fallback switch only when a kind is picked); Top N pre-fills 5 only if empty; snapshot preview shows "Quy tắc đơn vị khác mặc định".
- Client: rule text appends non-default option sentences (vi/en).
- Shared: `UNIT_PAIR_COUNTINGS`, labels, `UNIT_TOP_N_SUGGESTED`, `describeUnitRuleOptions`.
- Docs: public-site, architecture-competition-and-public, architecture-data-and-media, runbook (new "Migration phase 08"), changelog.

## Verification
- Migration applied on `_test` (`kamito_tt_w1p36c_test`), rollback SQL run (4 statements), `migrate status` pending, re-applied, up to date.
- ranking-engine vitest 69 pass (new `unit-rule-options.test.ts`, 14 cases); shared test 5 pass; worker vitest pass; client vitest pass.
- API e2e pass: new `ranking-unit-rule-options.e2e-spec.ts` (6), unchanged `ranking-unit-table`, `public-unit-rankings`, `ranking-admin-lists-rules`, `ranking-admin-snapshots`, `ranking-snapshot-immutability`, `ranking-triggers`, `ranking-unit-table-performance`, `public-rankings`.
- Admin browser `ranking-unit-table.browser.mjs` 7/7 (2 new).
- lint + typecheck clean: shared, ranking-engine, worker, api, admin, client. Full builds not run (typecheck only); client Playwright not run (per instruction).

## Notes / decisions
- Public rule fallback: snapshot with `unitAggregation` set but new columns null (built between 130101 and 140000) reads defaults, not the live list (that is what it was built with). Snapshot with `unitAggregation` null reads the list.
- "Không tính" reason reuses `counted:false`; no new contributor field, so stored JSON and public payload shape for contributors unchanged.
- Files <200 lines except none over; `snapshot-preview-page.tsx` ~193.
- Client Playwright `rankings-unit-table.spec.ts` unchanged; intro text now has an extra (empty) option slot, whitespace-normalized.

## Fix round (review 8.5/10)
- M1: kind fallback now fires only when the entry unit exists and its kind differs from the filter; hidden right-kind unit with includeHidden=false stays unattributed (engine test added).
- M2: pair tie-break uses `Intl.Collator('vi')` on the full name, then id (tests: Đa vs Dz, Ăn vs Az).
- L1: after marking counted, contributors re-sorted points desc then counted first (test added).
- L2: client prints the hidden-units sentence only when `includeHidden === false`.
- L3: JSDoc restored to `SnapshotPreviewPage`; `unitRuleNotes` computed once.
- L4: vi sentence reworded ("khác loại với bộ lọc ... thuộc loại của bộ lọc").
- L6: clearing "Loại đơn vị" sets `unitKindFallback` to false in the form.
- L5 kept as is.
- Results: engine vitest 72/72, shared 5/5, API e2e (rule-options, unit-table, public-unit-rankings) 28/28, admin browser ranking-unit-table 7/7, lint + typecheck clean (engine, admin, client, worker, api).
