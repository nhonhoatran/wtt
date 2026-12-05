# UI verify — V1 admin (P01d wizard params, P01b admin brand + settings)

Checker: separate agent, not the author. Code-level only (nothing rendered). Worktree `F:/wtt-wt/v1-int`, diff vs `2646eaa`, `apps/admin` (+ the registry rows in `packages/shared` that /settings renders).
Checklists: `ui-consistency-checklist-p01d.md`, `ui-consistency-checklist-p01b.md` (admin part).

## Differences

### apps/admin/src/pages/event-hub/use-draw-preview.ts against the draw wizard (P01d)
- **GROUP_TOO_LARGE refusal hidden on a redraw** (line 77). `error` is dropped whenever `seedWithoutOversizedGroupCount(seed, failure)` is non-null. On a redraw whose draft group count still fit (seed keeps a numeric `groupCount`, no fallback happened), a *live* edit that makes a group > 20 returns GROUP_TOO_LARGE → error is suppressed → no red Alert, `blocked` false, summary falls back to `defaults.data` (stale), "Bốc thăm" enabled; the refusal only shows after the commit fails. Checklist: "the red Alert above the steps shows the Vietnamese text" on editing. Fresh draws (no `initial.groupCount`) are unaffected. Fix: apply the fallback check only to `defaults.error` (body === null), not to `live.error`.
- **Fallback is silent.** When the draft's group count no longer fits, the wizard reopens with default sizing and says nothing. The wizard's other "your numbers changed / heads-up" cases use `Alert type="warning" showIcon` (2 of 2: third-place hint, "Đã có nhánh nháp…"). A one-line warning ("Số bảng của bản nháp không còn hợp lệ, đã tính lại theo số VĐV mỗi bảng mặc định.") would match. Not in the checklist; judged by the wizard's own pattern.

### apps/admin/test/draw-labels.test.mjs (P01d checklist line "mirror test pins both to the engine values")
- Test asserts literals `3` and `20`, not `@kamito/competition-engine` `MIN/MAX_GROUP_SIZE` (admin already depends on the engine). A change in the engine would not fail it. Code-only, no user-visible effect today.

### apps/admin/src/pages/settings-field.tsx + MediaUploadField in /settings (P01b)
- **"Khôi phục mặc định" leaves a stale state in the media row.** The settings holder sets the value from outside (`form.setFieldValue(key, null)`); `MediaUploadField` keeps its internal `phase='ready'` and `url`, so after reset the row shows button "Chọn ảnh", no preview, but a green **"Sẵn sàng"** tag (`tag` is computed from phase/url, not value). The other 7 usages are in create/edit forms where the value never changes from outside, so this only appears in this holder. Checklist: reset "behave[s] as for other rows". Fix in the shared field (derive tag/preview from `value`, or reset phase/url when `value` becomes null) — benefits every holder.
- **Hint wording/form.** `"PNG/JPG/WebP, nền trong hoặc trắng"` — a fragment without full stop; the only other hinted usage writes a sentence with full stop ("Ảnh ngang, hiển thị ở đầu trang giải."), 1 of 1. The file-type list is a literal while the field's `accept` comes from server config (`/admin/media/config`), so it can drift. Suggest "Ảnh nền trong hoặc nền trắng." (types already enforced by the picker).
- **Setting-specific text in the generic `media` case.** Both the hint and `describeDefault` ("Để trống (hiện kiểu logo đã chọn)") are hard-coded on `editor.kind === 'media'`, so any future media setting would read as a logo. Every other kind's default text is derived from editor/default data (10 of 10). The default wording itself is checklist-settled; only its placement differs. Low.
- **Two names for one option in the "Kiểu logo đầu trang" row.** Description says "VTTF là logo chữ VTTF, Tên site là chữ tên site…" while the options read "Logo chữ VTTF" / "Tên site (chữ)". Use the option labels verbatim in the description.
- Editor width: 9 of 10 single-control editors use `CONTROL_WIDTH`/`NUMBER_WIDTH` ("keeps every setting editor aligned"); the media row has no width (buttons left-aligned, preview up to the 640 px form). Structured editors (nav/social) also run wide, so not a convention break; listed for awareness only.

### apps/admin/src/layout/admin-sider.tsx (P01b)
- Brand icon corner radius: the SVG uses `rx = radius.card*2` on a 64 grid → 9 px at 36 px; the TEXT letter square uses `radius.card` = 8 px. 1 px, visible only side-by-side across modes. Colour matches (`#EC1E24` = `tokens.color.primary`, generated from tokens by `scripts/generate-brand-icons.mjs`).

## True, but not this task's
- Admin tab icon is the 2×2 VT/TF monogram SVG at all sizes; the public site ships the compact "V" for 16 px (`favicon.ico`). Checklist's admin line asks only for `/favicon.svg`; legibility at 16 px unevaluated.
- Admin sider ignores an uploaded `site.logoMediaId` (public header: upload → wordmark → text). Checklist scopes the sider to WORDMARK/TEXT only.
- Range wording differs between pages: wizard extra "Từ 3 đến 20 VĐV." (checklist-agreed) vs /settings validation "Trong khoảng 3–20 VĐV" (existing generic rule).
- Wizard number inputs have no width; other event-hub modal InputNumbers use `width: '100%'`. Pre-existing.
- `stale identity`: sider/tab update only after reload (checklist "Known edges").

## Whole set
- **Wizard params step, 5 number fields:** groupSize now `min/max` from mirrored constants, extra a full sentence with full stop — matches the 3 other hinted fields; `groupCount` has no max (as specified). 5/5 consistent. Differences above are in the preview hook, not the fields.
- **/settings rows touched (6):** 3 boolean (`public.match.showSummary`, `public.match.showPath`, `publicAccounts.enabled`) match the 5 existing booleans (label "Hiện…/Cho phép…", description "Tắt thì …", `Bật/Tắt` switch, default "Bật/Tắt"). `site.logoStyle` choice matches the 2 existing choice rows. `draw.groupSize` max 16→20 uses the shared number editor/rule. `site.logoMediaId` (media) differs as listed (reset tag, hint, generic-case text).
- **Shell (sider, tab title, favicon):** consistent apart from the 1 px radius; `document.title` is set in one place only (no other page sets it).

## Not evaluated (rendering only / not read)
- Rendered sizes: media preview of a wide (1200×200) or square logo inside the 640 px settings card (antd `Image` width rules), wrapping of the longer groupSize `extra` on mobile, sider icon alignment in drawer vs desktop, favicon legibility at 16 px.
- antd component CSS (from the library, not read): colours/contrast of tags, Alert, sider text are unevaluated beyond the token values written.
- Settings row order relies on the API returning registry order ("…kiểu logo bên dưới" assumes `logoStyle` directly below `logoMediaId`); API ordering not read.
- Keyboard/focus/axe, server messages' exact Vietnamese (API side), and the public site (`apps/client`) part of P01b — out of scope.

Cost: 3 surfaces compared (wizard params step, /settings display + publicAccounts groups, admin shell) plus the 8-usage MediaUploadField family; ~21 project files opened (several partially); ~17 searches. Counts kept approximately — estimate.

## Re-check (fixes 1887921, 0c3f978; diff 859defe..0c3f978)

| # | Item | Result |
|---|---|---|
| 1 | Redraw error hidden after edits | Fixed. `isDraftSizingFallback` hides only the first (defaults) refusal (`body === null`); a refused live edit sets `error` → red Alert + `blocked` (Bốc thăm disabled). Unit test covers both branches. |
| 2 | Silent fallback | Fixed. New `Alert type="warning" showIcon`, full sentence + full stop, inside the params fragment before the third-place hint — same component, props and position family as the wizard's 2 other warnings. |
| 3 | Stale "Sẵn sàng" after reset | Fixed in the shared field: value truthy→empty from outside resets phase (`ready`→`idle`), url, error, pendingId. |
| 4 | Hint fragment / type literal | Fixed. Hint now "Nên dùng ảnh nền trong hoặc nền trắng." (sentence, full stop, no type list), from editor data. |
| 5 | Logo copy in generic `media` case | Fixed. `hint`/`emptyLabel` live on the setting's editor (like labels/descriptions); generic fallback "Để trống" matches the `text` kind's wording. |
| 6 | Option names in description | Fixed. Description quotes "Logo chữ VTTF" / "Tên site (chữ)" verbatim; straight quotes as other registry strings. |
| pin | Mirror test | Fixed. Compares with `@kamito/competition-engine` exports (re-exported from `index.ts`); `node --test test/draw-labels.test.mjs` run: 13/13 pass. |
| — | Sider radius 9 vs 8 px | Not changed (skipped by coordinator); stays a 1 px low-priority difference. |

**Other 7 MediaUploadField uses unaffected:** the new effect fires only when `value` goes truthy→empty. In content, event-type (×2), event, player, sponsor (×2), tier (×2) forms nothing sets those fields from outside (no `setFieldValue/resetFields` on them; no caller passes `previewUrl`), so it only runs after the field's own "Xóa ảnh", where state is already cleared — a no-op. (That is 9 call sites in 6 files beside settings; the earlier "7" counted files/forms loosely.)

**Remaining difference (low):** the new warning text hard-codes "20" (`draw-wizard.tsx` line ~143) while the params step builds its range from `MAX_GROUP_SIZE` (P01d checklist: bounds from the mirrored constants, not literals in JSX). Use `${MAX_GROUP_SIZE}`.

Note, not a difference: the reset warning stays for the whole wizard session, even after the user edits the numbers; it describes what happened on open, so it stays true. The third-place warning, by contrast, follows the current numbers.

### Whole set again
- Wizard params step: 5/5 number fields consistent; notices: 3 warning Alerts (reset, third-place, existing draft) all `type="warning" showIcon` sentence messages; 1 literal (above).
- /settings, 6 touched rows: 6/6 now match their kind's family (boolean ×3, choice ×1, number ×1, media ×1 — media copy from editor data, reset clears). Media row width still uncapped (structured editors also wide; not a convention break).

Not evaluated (unchanged): rendering (preview sizes, wrapping, drawer alignment, 16 px favicon), antd CSS colours, API row order, keyboard/a11y, the redraw flow end-to-end against a live API (logic read + unit test only).

Re-check cost: 1 diff read, 1 test run, 4 searches, 0 new files opened beyond the diff. Running total ≈ 22 files, ≈ 21 searches, 1 test run (estimate).
