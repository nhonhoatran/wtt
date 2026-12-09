# Code review — P09a admin English locale (MVP)

Range `1fb0ede..v9/09a` (90fe186, acbc233, 7e8ab30, 18e978b, 45c00f1, 84782a0). 64 files, +1455/-248. Static review plus a static UI check against `ui-consistency-checklist-p09a.md`. Browser specs not run (the lead runs them).

**Score: 8/10.** Clean design, flag-off path almost exactly as before. Two things should be fixed before merge: the "typecheck catches missing EN keys" promise is not true, and one flag-off DOM change.

## Checks run (worktree, 2026-12-09)
- `pnpm --filter @kamito/admin test`: 379/379 pass. `pnpm --filter @kamito/admin lint`: clean. Admin and client `tsc --noEmit`: clean.
- Client unit `tests/unit/admin-group-withdrawal.test.ts` (imports admin `group-card`): 4/4 pass, so the public client is not broken by the `.ts` imports.
- Scratch `tsc` 6.0.3 probe of `defineCopy` (see H1).
- antd 5.29.3 `Space` source read: `toArray(children, { keepEmpty: true })`, so a whitespace string child becomes its own `.ant-space-item` (see M1).
- Refine core 5.0.12 `I18nContextProvider` passes the `i18nProvider` prop straight into context, so building a new provider per language (`app.tsx` `useMemo`) re-renders Refine's own texts. OK.

## Critical
None.

## High
**H1. `defineCopy` does not catch missing, extra or wrong-shaped EN keys at typecheck.** `apps/admin/src/i18n/define-copy.ts:12`
- `T` is inferred from both `vi` and `en`. When they differ, TS widens `T` to `CopyTable`, or to a union of the two shapes, and reports no error. Probed cases, all with no error: `en` missing a key; `en` with an extra key; `en` missing spread keys (the `SHELL_COPY` pattern); a function in `vi` against a string in `en`.
- The docstring (`define-copy.ts:11`) and `docs/code-standards.md:644` ("thiếu key tiếng Anh thì typecheck báo lỗi") both claim otherwise. That claim was the main reason for choosing DP1.
- What catches it today: the runtime test `admin-locale.test.mjs` "each copy table…". It only covers 7 hard-coded files, so new copy files in later rounds are unguarded. Using a missing key often fails at the use site, but not always (e.g. inside a template literal).
- Fix (verified in the probe: all four cases error, valid tables still compile):
  ```ts
  export function defineCopy<T extends CopyTable>(copy: { vi: T; en: NoInfer<T> }): Copy<T> { return copy; }
  ```
  Nested `Record<string,string>` maps (`reasons`, `statusLabels`…) still need the runtime test.

## Medium
**M1. Flag off is not byte-for-byte on the overview page.** `apps/admin/src/pages/dashboard/live-events-card.tsx:54`
- Before: `<Space>Giải đang diễn ra <Tag>` gave 2 Space items.
- Now: `<Space>{t.liveTitle} <Tag>` gives 3 items. The middle one holds `" "` in its own `.ant-space-item`, which adds one gap (about 8px) plus a space before the "N giải" tag.
- Fix: `<Space>{`${t.liveTitle} `}<Tag …>`, or drop the literal space: `{t.liveTitle}<Tag…>`. In both, the trailing space collapses as it did before.
- I scanned the other `{t.x} <El>` sites: Button (antd merges adjacent strings), Link and Flex anonymous text all render the same as before.

**M2. Vietnamese strings are copied into the copy tables instead of reusing the constants that still exist (DRY, drift risk).**
- `event-list-copy.ts:16` `lifecycle` duplicates shared `EVENT_LIFECYCLE_LABELS`, which the event hub and other screens still use.
- `event-list-copy.ts:13-15` duplicates `PUBLISH_LABELS`/`PUBLISH_OPTIONS`; `all` duplicates `LIFECYCLE_ALL_LABEL` (`event-labels.ts:69-71`).
- `dashboard-copy.ts:44` duplicates `PENDING_STATUS_LABELS`.
- `dashboard-copy.ts:46-47` duplicates `ACTIONS[].label/hint` in `quick-actions-card.tsx`.
- `dashboard-copy.ts:62` duplicates `JOB_QUEUE_LABELS`, which is now exported but read by nothing.
- Effect: editing the old constant no longer changes this screen, and it still changes the others, so wording splits silently. The plan's Key Insights say the existing constants are the `vi` side.
- Fix: on the `vi` side, reference the constants: `lifecycle: EVENT_LIFECYCLE_LABELS`, `draft: PUBLISH_LABELS.DRAFT`, `published: PUBLISH_LABELS.PUBLISHED`, `all: LIFECYCLE_ALL_LABEL`, `statusLabels: PENDING_STATUS_LABELS`, `queueNames: JOB_QUEUE_LABELS`. Move `JOB_QUEUE_LABELS` out of `job-queue-labels.ts`, or have `jobQueueLabel` import the copy lazily, to avoid an import cycle. This is the same pattern already used for `SHELL_LABELS`, `ROLE_LABELS` and `DEPENDANT_LABELS`.

**M3. Turning the switch on in `/settings` has no visible effect until a full reload.** `apps/admin/src/pages/settings-page.tsx:65`
- `loadCurrentUser()` caches `pending`. The header reads `user.adminEnglishEnabled` from that cached identity, so the admin who just turned it on sees no "English" item. The same applies to turning it off while already on EN.
- The changelog says "Hoàn tác: … hiệu lực tức thì", but the setting description says "lần tải trang kế tiếp".
- Fix (pick one):
  - After a successful save whose `changed` list includes `admin.englishEnabled`, call `await loadCurrentUser(true)` and invalidate Refine identity and `['auth-gate']`.
  - Or align the changelog and the description with "after reload" for both directions.

## Low
- **L1. Untranslated text inside translated areas (accepted under DP8 and the scope, but list it for the next round):**
  - settings `editor.unit`, which gives "Between 1 and 60 giây" (`settings-field.tsx` `t.range` / `describeDefault` number)
  - `choice` option labels and the `validateBilingual` messages
  - dashboard `roundTitle` and `AUDIT_ACTION_LABELS`
  - Refine `resources[].meta.label` in `app.tsx`, which feeds `{{resource}}` in EN notifications ("Created Giải đấu")
  - `useBreadcrumbTail` strings on untranslated pages
- **L2. Sider width with long EN labels.** 'Units (delegations/clubs)' (25 chars) and 'Age / skill categories' sit in a 240px sider with an icon. antd Menu titles use ellipsis, and the checklist says "không cắt chữ bằng ellipsis mới". Check at 1440 in the lead's browser run; shorten to "Units" / "Categories" if they get cut.
- **L3. Gaps in the browser spec `admin-locale-switch.browser.mjs`:**
  - It never asserts a Refine-drawn or antd-locale text after switching, though the Success Criteria require "nút Refine, phân trang antd là tiếng Anh". Suggestion: on `/events` with an empty list, assert antd Empty "No data" vs "Không có dữ liệu", or open a Popconfirm.
  - Flag-off parity is only checked through the account-menu items. M1 would pass the spec.
- **L4. Terminology.** `COMMON_COPY.en.dependants.subEvents = 'competition events'` against the glossary's "Events" (DP10). Pick one.
- **L5. Dead exports, kept on purpose under the "do not delete" rule:** `vi.ts` `i18nProvider`, `REASON_MESSAGES`, `UNSAVED_MESSAGE` (now exported), `DEPENDANT_LABELS`, `JOB_QUEUE_LABELS`, `BRAND_TAGLINE`. Fine. M2 would give `JOB_QUEUE_LABELS` a reader again.
- **L6. Plan bookkeeping.** The phase file still says `Status: pending` and its Todo list is unchecked.

## Focus items requested
- **Flag off / field missing.** `applyAdminEnglishFlag(res.data.adminEnglishEnabled === true)` treats a missing field as off.
  - Index.html `lang="vi"` stays, and the store re-sets `vi`.
  - antd `viVN` and dayjs `vi` are set the same way as before. They moved from `app.tsx` module scope to `AdminLocaleConfig` and the store's module init, which is imported via `app.tsx` before render.
  - Refine `vi` translate logic is identical to the old provider.
  - Every VI string diff I read is character-identical. The only DOM change is M1.
- **Removed `ConfigProvider` and `dayjs.locale` from `app.tsx`.** This moved the code rather than losing behaviour: same `theme={antdTheme}`, same locale, and `dayjs/locale/vi(.js)` still imported. Acceptable under the no-delete rule. Nested `ConfigProvider`s in the sider and draw-reveal set only `theme`, so they inherit the locale.
- **localStorage.**
  - Read and write go through `stored-choice.ts`, which wraps storage in try/catch.
  - Values are allowlisted by `isAdminLocale`, so 'fr' or 'EN' is dropped.
  - A choice equal to `vi` removes the key.
  - The flag off removes the key.
- **XSS.** No `dangerouslySetInnerHTML`. `lang` only ever gets `vi`/`en`. `siteName` is rendered as text and through `document.title`.
- **Re-render.**
  - `useCopy` and `useAdminLocale` use `useSyncExternalStore`.
  - Menu `useMemo` depends on `[user.role, locale]`.
  - The tab-title effect depends on `[siteName, t.tagline]`.
  - The Refine provider is rebuilt per language.
  - Code outside React (`pickCopy` in confirm, step-up, auth-provider, request-copy) reads the language at call time.
  - The re-login reason is recomputed on each render.
  - No stale memoized labels found.
- **Login page.** It follows the stored choice and has no switch (DP5). If the flag is off and EN is still stored, the login page stays EN until the next `/auth/me`. That is accepted in Risks.
- **`/auth/me` contract.** It only adds a boolean. The only exact-keys assertion is `auth.e2e-spec.ts:31`, which was updated. The public client does not call `/auth/me` in src. Admin browser fixtures that mock `/auth/me` without the field get the "off" behaviour, which is correct.
- **Missing or empty EN keys.** At runtime all 7 tables match, Refine `en` matches `vi` keys and placeholders, and every menu key and setting group has an EN label (unit test). At typecheck nothing is guaranteed (H1).
- **Mixed-language pages.** See L1. Out-of-scope screens stay VI while antd and dayjs switch to EN (DP9, accepted). Grep found no `startOf('week')` or `dddd` formats affected by the dayjs locale change.
- **Files under 200 lines.** All changed files pass. Largest: `dashboard-copy.ts` 137 lines, browser spec 135.
- **`.ts` import extensions.** Node-tested copy and store files use `.ts`, as `code-standards` says. `http-client.ts` stays self-contained for the client typecheck (45c00f1). `api-problem.ts` now value-imports the store chain (dayjs, react); admin unit tests still load it.

## UI check vs `ui-consistency-checklist-p09a.md` (static)
| Item | Result |
|---|---|
| Header: no new bar element | Pass. The item is inside the existing account Dropdown. |
| Locale item first, no icon, target-language label, `<span lang>`, only when flag true | Pass (`admin-locale-menu-item.tsx`, `admin-header.tsx:509`) |
| Click switches instantly, no toast, dropdown closes | Pass (`setAdminLocale`, no message call) |
| Menu and breadcrumb via `localizeMenuGroups`; icons, order and groups unchanged | Pass. Unit test checks paths and icons. Ellipsis risk L2. |
| Role label under name: same Typography, `fontSizeSM` | Pass |
| Login: Card maxWidth 400, Title 3, no switch | Pass |
| Settings: shared boolean SettingField On/Off, new group tab "Giao diện quản trị"/"Admin interface" | Pass |
| LoadError / RequireAccess / OfflineBanner: only texts change | Pass |
| Status tags: colours unchanged | Pass (LIFECYCLE_COLORS, PENDING_STATUS_COLORS) |
| Refine buttons through `en.ts`; page-specific children in copy | Pass (CreateButton children `t.add`) |
| `html[lang]` follows locale | Pass |
| Nothing copied from client CSS/URL switch | Pass |
| Glossary: Tournaments / Events / Players / Rankings / Score entry / System settings / Admin sign in / Tournament admin / Referee… | Pass, except L4 |
| Sentence case, final dots mirror VI, no "!" | Pass |
| Flag off: "giống trước" | **Fail (M1)**: an extra Space item in the live-events card title |
| 360x640 no overflow; sider at most 2 lines | Needs the browser run. The spec covers overflow, not sider ellipsis (L2). |

## Recommended actions (order)
1. H1: add `NoInfer` to `defineCopy`, then re-run the admin typecheck.
2. M1: remove the literal space in `live-events-card.tsx:54`.
3. M2: point the `vi` sides at the existing constants.
4. M3: refresh identity after saving `admin.englishEnabled`, or fix the changelog and description wording.
5. L3: add one antd-locale assertion to the browser spec. L2: check the sider in the browser.

## Unresolved questions
- M3: should turning the switch on show the menu item without a reload, or is "next load" fine in both directions?
- L4: "competition events" or "events" for `subEvents`?
