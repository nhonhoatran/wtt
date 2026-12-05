# UI consistency checklist - phase 02d

Written by hand from the code (no skill run), read 2026-12-05. Three regions are touched; counts are taken over the files named in each block. The code wins over this copy.

## 1. Group scoring rule form against catalog rule forms (both forms that take rulesLocked) - from group-scoring-rule-form.tsx, 2 members of 2 candidates in apps/admin/src/resources (group-scoring-rules, match-formats)

Search: `rulesLocked` over apps/admin/src/resources/**/*.tsx; `<InputNumber`, `<Switch`, `extra=` over the same two form files.

- [ ] holder - the shared catalog page (CatalogCreatePage / CatalogEditPage) with the fields component below it, the locked alert first (RulesLockedAlert) - 2 of 2, 2 files
- [ ] new numeric field "Điểm khi bị truất quyền" - InputNumber min 0 max 100 precision 0, same as its four sibling point fields, placed right after "Điểm khi thua trận dang dở" - 4 of 4 point fields, 1 file; `disabled={rulesLocked}` - the locked numeric fields, 5 of 5 in this form and 3 of 4 in match-format-form (the unlocked one is the estimate)
- [ ] clearable number - no convention: 0 of 24 InputNumber in resources use allowClear or a placeholder, and the installed antd InputNumber type has no allowClear; as asked otherwise: placeholder "Như trận bỏ dở", emptying the field sends null - level 1, the phase file
- [ ] helper text under a field - `extra` on the Form.Item, plain sentence ending in a full stop - 7 of 7 Form.Item with extra in the two rule forms
- [ ] new switch "Tự bốc thăm khi vẫn hòa" - Form.Item with valuePropName="checked" and an `extra` sentence, as isDefault/isActive do - 3 of 3 switches in the two rule forms; locked state: no convention for a switch under rulesLocked (the existing ones disable only for isDefault), so as asked: `disabled={rulesLocked}`
- [ ] order of fields - points together, then mode, then tiebreakers; the lot switch goes directly under the tiebreaker list because it depends on it - level 1 (phase file), no convention
- [ ] server rejection - 422 field errors shown through the shared form helper (the catalog pages map `fields` to the form), not a new alert - 2 of 2
- [ ] not copied from match-format-form: its suffix units ("ván", "phút"); the points fields carry no suffix

## 2. Group standings columns (admin event hub) against the other consumer of the shared columns - from group-standings-columns.tsx, 2 members (group-card.tsx, best-placed-card.tsx)

Search: `standingsColumns` over apps/admin/src/pages/event-hub.

- [ ] columns - the shared `standingsColumns`, no per-card copy - 2 of 2
- [ ] lot mark - the existing `<Tag>Bốc thăm</Tag>` inside the name cell after "Đi tiếp" (best-placed already shows it there); wrapped in the antd Tooltip "Xếp bằng bốc thăm tự động", hover and focus as table-board-card.tsx does (`trigger={['hover','focus']}`) - the shared piece, 1 of 2 consumers wired today; group rows get it by carrying `byLot`
- [ ] data - `GroupStanding.byLot?: boolean` in draw-types.ts, optional like StandingsRow.byLot - the shared row type
- [ ] open tie - rank shows "-" while rank is null and the manual-tiebreak prompt stays; a lot-ordered block shows real ranks and no prompt - behaviour follows the API (needsManualTiebreak false)
- [ ] note under the table - the best-placed card prints one; the group card is outside this phase's file list, so the tag and tooltip carry the meaning there - the one precedent, 1 of 1, not copied
- [ ] not copied from best-placed-card: its `qualified: false, byLot: false` masking while provisional (groups show lots only once the group is finished, which the engine already guarantees)

## 3. Client group standings (public) against the best-placed table - from best-placed-standings.tsx, 2 members (group-standings.tsx, best-placed-standings.tsx) sharing standings-row-cells.tsx

Search: `StandingsRowCells`, `pageStyles.note`, `t.bestPlaced` over apps/client/src/components/groups.

- [ ] cells - the shared StandingsRowCells; the mark goes in its rank cell, so both tables get it - 2 of 2
- [ ] mark - a small muted text after the rank number (`styles.lotMark`, same size as the seed pill, 11px), wording from the dictionary (`t.lotMark` "Bốc thăm" / "By lot"); it is real text, so no hidden copy is needed - 1 precedent in the same cell (the hidden qualified text), this part not copied
- [ ] note - one `<p className={pageStyles.note}>` under the card inside the group's section, text from `t.lotNote`, shown only when some row has byLot - same element and class as best-placed notes, 1 of 1
- [ ] row data - `StandingsRowData.byLot?: boolean` optional (best-placed rows already carry it; group rows now do)
- [ ] strings - no literals in components; vi and en keys come from phase 02a (not edited here) - 2 of 2 existing notes use the dictionary
- [ ] not copied from best-placed: it shows its note only when `final`; a group row only has byLot when the group is finished, so no extra condition
