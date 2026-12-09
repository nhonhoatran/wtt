# Phase 01a — Public match page: "Tóm tắt" and "Đường đến trận này" switches (Wave V1, group V1-A)

Cook: `/ck:cook --auto F:/wtt/plans/261204-1108-vttf-boss-feedback-priorities/phase-01a-public-match-summary-and-path-switches.md`
Blocked by: phase 00 picks landed (develop in worktree `F:/wtt-wt/v1-p01a`, branch `v1/p01a`; merge after the W8 gate is GREEN).
Parallel with: 01d. Before: 01c, 01b (they extend the same site-config files).

> **Status (2026-12-04):** Done on `v1/integration` (HEAD `ed4b76a`; branch `v1/p01a` af69306, f1f7ac8). Reviewed, review fixes applied. Merged into `main` `f0f9f39`; current remote history includes this change. Review: [code-reviewer-261204-p01a-match-switches](reports/code-reviewer-261204-p01a-match-switches.md). Gate: [tester-261204-v1-regression-gate](reports/tester-261204-v1-regression-gate.md).

## Context Links
- plan.md decision **D1** (exception to the default rule: summary hidden on deploy)
- `reports/gap-analysis-261204-boss-notes-vs-code.md` row B8
- Pattern: `public.matchRelatedLimit` (setting → `/site` config → `apps/client/src/lib/load-match-context.ts`)
- UI checklist example: `plans/261130-0948-match-day-hardening-and-feature-program/ui-consistency-checklist-w7.md`

## Overview
Priority P0 · status merged into `main` `f0f9f39` · effort S (~2.5 h).
Two global switches gate the two blocks under the score table on the public match page. Components stay; only rendering is gated.

## Key Insights
- The page is `apps/client/src/app/[locale]/events/[slug]/matches/[matchNo]/page.tsx` (lines 105–106: `<MatchSummary>` always, `<MatchPath>` when `context.rounds`).
- The client reads AppSettings only through `GET /site` (`PublicSiteQuery.config()` → `PublicSiteConfig.display`), fetched by `getSiteConfig()` with tag `settings`. `PUT /admin/settings/:key` already revalidates tag `settings`, so a flip shows on the next render. No new endpoint.
- `loadMatchContext` already reads `config.display.matchRelatedLimit` with a registry fallback; extend it, do not add a second fetch.
- `apps/api/test/public-site.e2e-spec.ts` asserts the exact whitelisted field paths → must list the two new paths.
- No other code constructs `PublicSiteDisplay` (grep `rankingExpiringSoonDays`: query, contract, rankings page, e2e only).

## Switch
| Key | Type / default | Group | Read by | Flipped |
|---|---|---|---|---|
| `public.match.showSummary` | boolean, **false** (D1) | display | API `/site` → `display.showMatchSummary` → `loadMatchContext` | true = "Tóm tắt: …" line shows again (today's behaviour) |
| `public.match.showPath` | boolean, true | display | same → `display.showMatchPath` | false = "Đường đến trận này" hidden |
API down → registry defaults (summary hidden, path shown).

## Requirements
- F1 default deploy: summary hidden on every match page (individual, team tie, group, KO); path unchanged.
- F2 both switches editable at admin `/settings` (group "Hiển thị"), audited by the existing `setting.update`.
- F3 hiding a block leaves no empty heading or gap in the main column.
- NF: no new request per page; files < 200 lines; copy for labels in Vietnamese like neighbours.

## Architecture
`AppSetting` row → `AppSettingsService.getMany` in `PublicSiteQuery.config()` → `PublicSiteConfig.display.{showMatchSummary, showMatchPath}` → client `getSiteConfig()` (cached, tag `settings`) → `loadMatchContext()` returns `showSummary`, `showPath` → page renders conditionally.

## Related Code Files
- Modify: `packages/shared/src/public-site-display-settings.ts` (2 definitions), `packages/shared/src/public-site-contract.ts`, `packages/shared/src/public-site-display-settings.test.ts`, `apps/api/src/modules/public-events/public-site.query.ts`, `apps/api/test/public-site.e2e-spec.ts`, `apps/client/src/lib/load-match-context.ts`, `apps/client/src/app/[locale]/events/[slug]/matches/[matchNo]/page.tsx`, `apps/client/tests/e2e/support/content-settings.ts` (export generic `withAppSetting`), `apps/client/tests/e2e/event-pages.spec.ts`, `docs/public-site.md`
- Create: `plans/261204-1108-vttf-boss-feedback-priorities/ui-consistency-checklist-p01a.md`
- Delete: none. `match-summary.tsx`, `match-path.tsx` and their tests stay.
- Must not touch: `match-summary.tsx`, `match-path.tsx`, i18n json files, `site-header.tsx`, `layout.tsx`.

## Implementation Steps
1. Run `ui-consistency:finding-patterns` on the match page main column (sections, `section-title` spacing, sibling tie/score-table blocks). Write `ui-consistency-checklist-p01a.md` (format of the W7 checklist): what must look identical when a block is hidden.
2. `public-site-display-settings.ts`, inside `publicSiteDisplaySettings`:
   ```ts
   matchShowSummary: defineAppSetting({ key: 'public.match.showSummary', group: 'display',
     label: 'Hiện dòng "Tóm tắt" ở trang trận',
     description: 'Dòng tóm tắt kết quả dưới bảng điểm (ví dụ "X thắng 3–1, vào Tứ kết"). Tắt thì ẩn.',
     schema: z.boolean(), defaultValue: false, editor: { kind: 'boolean' } }),
   matchShowPath: defineAppSetting({ key: 'public.match.showPath', group: 'display',
     label: 'Hiện mục "Đường đến trận này" ở trang trận',
     description: 'Các trận trước đó của hai bên trong nhánh đấu. Tắt thì ẩn.',
     schema: z.boolean(), defaultValue: true, editor: { kind: 'boolean' } }),
   ```
   Registry needs no change (`...publicSiteDisplaySettings` already spread).
3. `public-site-contract.ts` `PublicSiteDisplay`: add `showMatchSummary: boolean;` and `showMatchPath: boolean;` with one-line doc comments.
4. `public-site.query.ts`: append both defs to the `getMany` tuple and map into `display`. Keep the file < 200 lines (now 102).
5. `load-match-context.ts`: `MatchContext` gains `showSummary: boolean; showPath: boolean;`; values = `config?.display?.showMatchSummary ?? appSettingRegistry.matchShowSummary.defaultValue` (same for path).
6. `page.tsx`: `{context.showSummary && <MatchSummary … />}` and `{context.showPath && context.rounds && <MatchPath … />}`. Nothing else changes.
7. `content-settings.ts`: export the existing private `withAppSetting` (keep `withHomeSections`, `withSiteNavItems`).
8. Tests (below), then `docs/public-site.md`: one paragraph under the match page section naming both keys and defaults.
9. Run `ui-consistency:verifying` against the checklist (vi + en, desktop + mobile, KO match and team tie).

## Tests
- shared `public-site-display-settings.test.ts`: both keys found by `findAppSetting`, defaults false/true, schema rejects non-boolean. Fails on HEAD (keys absent).
- API `public-site.e2e-spec.ts`: whitelist adds `display.showMatchPath`, `display.showMatchSummary`; defaults returned; after `PUT` both flip. Fails on HEAD.
- Client Playwright `event-pages.spec.ts` (`world.playedMatchNo`, a played KO match): default → no text `Tóm tắt:` and heading "Đường đến trận này" visible; `withAppSetting(cms, 'public.match.showSummary', true)` → line visible; `withAppSetting(cms, 'public.match.showPath', false)` → heading absent. First assertion fails on HEAD.
- Existing `match-summary-sentence.test.ts` unchanged and green.

## Checks
```bash
cd /f/wtt-wt/v1-p01a && : "${PHASE_TEST_ENV:?path to a test.env whose DB ends in _test}" && set -a && . "$PHASE_TEST_ENV" && set +a && pnpm db:print-target
pnpm turbo run build --filter="./packages/*" && pnpm typecheck && pnpm lint
pnpm --filter @kamito/shared test && pnpm --filter @kamito/api exec vitest run test/public-site.e2e-spec.ts
pnpm --filter @kamito/client test && pnpm --filter @kamito/client test:e2e event-pages.spec.ts --workers=1
```

## Todo List
- [x] Checklist p01a written
- [x] Settings + contract + query
- [x] Client context + page
- [x] Tests (shared, API) + docs
- [x] Playwright `event-pages.spec.ts` (passed desktop + mobile, gate on `0c3f978`)
- [ ] `ui-consistency:verifying` passed (code-level check OK in `ui-verify-261204-v1-public`; rendered check open)

## Success Criteria
- [x] Fresh DB: match page shows no "Tóm tắt" line, path block as before (Playwright default assertion)
- [x] Flipping either switch at `/settings` changes the page, no deploy (Playwright flips via `withAppSetting`, passed). Revalidation timing not measured separately
- [x] Later full regression green: V5 API 1822 and complete gate passed, including both login-limit specs; initial V1 failure kept in its historical report
- [ ] New tests fail on HEAD (not recorded)

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Boss meant "Đường đến trận này", not "Tóm tắt" | M×L | Separate switch for path; ops flips, no deploy (D1) |
| Whitelist e2e forgotten → API test red | M×L | Step 4 + test list |
| Cached page keeps old block | L×L | Existing `settings` tag revalidation on PUT |
Rollback: reset both keys at `/settings` (DELETE = default) or revert the commit; no data.

## Security Considerations
Read-only display flags; editing needs `settings.update` (ADMIN). No personal data.

## Next Steps
01c then 01b extend the same contract/query files after this merges. Docs-manager adds a changelog line.

## Unresolved questions
1. Should the summary also be hidden in OG/meta description? Default: no (meta uses its own text, not `MatchSummary`).
