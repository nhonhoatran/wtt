# Code review: phase 04a, per-match livestream link

Branch `v4/04a`, range `f8b13d7..91e3027` (6 commits, 33 files, +752/-8). Reviewer read the spec, decisions, dev report and UI checklist, then ran the probes and tests listed at the end.

**Score: 7.5/10.** The design is sound: an allow-list parser that reuses `parseVideoUrl`, the embed recomputed on every read, a row lock and no version bump, audit and tags, optional contract fields, and no change to the CSP. Rollback was rehearsed again and passed. Three things should be fixed before merge: a 500 from URL normalization, the admin inline error that hides the field message, and the missing desktop icon. Common Facebook and YouTube live links are also rejected; that one needs the lead's decision.

Counts: Critical 0 · High 0 · Medium 3 (+1 spec gap for the lead) · Low 7 · UI findings 5 (1 Medium, 4 Low).

## Critical
None.

## High
None.

## Medium

### M1. A normalized URL can exceed the 2048 CHECK, so the request ends in a 500 (probe-confirmed)
- `apps/api/src/modules/matches/match-stream-dto.ts:17` applies `.max(2048)` to the raw input. `match-stream-url.ts:30` stores `url.toString()` (TikTok), and `parseVideoUrl` stores Facebook's `normalizedUrl = url.toString()`. Both percent-encode non-ASCII characters (one `ệ` becomes 9 chars).
- Scenario: a desk user pastes `https://www.tiktok.com/@` + 300 × `ệ` (324 chars). This passes zod, the stored value is 2724 chars, Postgres `Match_streamUrl_length_check` raises 23514, and `mapDbError` has no mapping for it, so the user gets **500 INTERNAL_ERROR**. The error reporter also fires. The probe reproduced this for TikTok and for Facebook `/<vi-slug>/videos/<id>/`.
- Fix (one line in the wrapper): in `parseMatchStream`, return null when the result's `url.length > 2048`. The user then gets 422 `fields.streamUrl`. Add an e2e case with a non-ASCII URL just under the raw limit.

### M2. The admin "inline field error" shows the generic 422 text, not `fields.streamUrl`
- `apps/admin/src/pages/results/match-stream-field.tsx:57` renders `problem.text`. `describeProblem` sets this to the API `error.message`, which `parseBody` always sets to **"Dữ liệu không hợp lệ"**. The field sentence ("Chỉ nhận link YouTube, Facebook hoặc TikTok (https://)", "Nhãn tối đa 60 ký tự", "Chứa ký tự không hợp lệ") is in `(problem.error as ApiError).errors`.
- Scenario: a desk user pastes an unsupported link and sees only "Dữ liệu không hợp lệ", with no hint of which hosts are allowed. A bad label also marks the **URL** input red (`status={problem ? 'error' : undefined}` sits on the URL input only). Editing the label does not clear the problem, because only the URL `onChange` calls `clearProblem`.
- This contradicts spec step 7 ("inline field error from `fields.streamUrl`") and the UI checklist.
- Fix: `const errors = (problem?.error as ApiError | undefined)?.errors;`. Show `errors?.streamUrl` under the URL input with `status="error"`, show `errors?.streamLabel` under the label input with its own status, and fall back to `problem.text` (BYE 409, network). Call `clearProblem` on label change too.

### M3 (UI). The stream icon is missing from every desktop match list
- The icon is only in `MatchCard` (`apps/client/src/components/matches/match-card.tsx:47`). From 1024 px up, `/events/:slug/matches` and the team page (`teams/[teamSlug]/page.tsx:51`) hide the cards (`cardsOnly`) and show `MatchTable` instead (`match-table.tsx`, "Desktop layout of the match list … same data as the cards"; `.view` is `display: block` from 1024 px). `SessionTableSchedule` (info page) and `VenueBoard` (board) have their own rows with `LiveBadge` and no icon.
- Scenario: at 390 px the list shows a camera on a match, and at 1440 px the same list shows nothing, so viewers on a desktop cannot find the stream. The checklist claim that cards render in "schedule lists, brackets, … results strip" does not hold (brackets and the strip do not use `MatchCard`).
- Fix: render `<StreamIcon>` in `MatchTable`'s status cell beside `StatusPill` when `m.hasStream`. Optionally do the same in `session-table-schedule.tsx:68` beside the LIVE badge or status text. `PublicScheduleMatch` already carries `hasStream`.

### M4 (spec gap, lead decides). The most common live links are rejected with a misleading message
Probe results, all 422 "Chỉ nhận link YouTube, Facebook hoặc TikTok":
- `https://www.facebook.com/watch/live/?v=<id>`: the Facebook Live permalink. The parser accepts only the `/watch` path.
- `https://www.facebook.com/share/v/<code>/` and `/share/r/`: what Facebook's "Share → Copy link" produces today.
- `https://www.youtube.com/@<handle>/live`: the channel's "live now" link that broadcasters publish.
- `https://www.youtube.com/live/<id>/`: the same as the accepted form but with a trailing slash.
- `https://vm.tiktok.com/<code>/`: TikTok's share short link in many regions. Only `vt.` is listed in the spec.

The message is confusing because the link *is* YouTube or Facebook. Suggested fix, wrapper only, without touching `video-url-parser.ts`:
- Rewrite `facebook.com/watch/live/?v=ID` to `https://www.facebook.com/watch?v=ID`, as is already done for YouTube `/live`.
- Accept `/live/<id>/?`, allowing the trailing slash.
- Accept `facebook.com/share/(v|r)/…`, `youtube.com/@…/live` and `vm.tiktok.com` as **link-only** (`embed: null`). Link-only needs no CSP change.

## Low
- **L1. The tag set does not match the surfaces that render `hasStream`.** In `cache-tags.ts:147`, `'match.stream': matchTags` omits `player-<slug>`, yet player pages render `MatchCard` with the icon (`player-results-list.tsx`, `player-upcoming-section.tsx`; tags `player(slug)`), so the icon there is stale for up to the matchday TTL. The set also includes `event-<slug>`, which `matchLifecycleTags` deliberately drops so the event header stays warm during play, and the header shows no stream. `draw-…` is also purged although bracket cells do not use the card select. Suggestion: `[...matchTags(c).filter(tag => tag !== t.event(c.eventSlug)), ...c.playerSlugs.map(t.player)]`, or document the TTL staleness.
- **L2. PUT replace semantics drop the label silently.** `match-stream.service.ts:27`: `{ streamUrl: X }` without `streamLabel` clears an existing label. The admin always sends both, so this is only a contract note for docs and other clients.
- **L3. Test gaps.** In `match-stream.e2e-spec.ts:80`, the test "does not write, audit **or enqueue**" never checks the queue (`tagsSince` is available). There is no normalized-length case (M1) and no test for label rejection on the label field (`fields.streamLabel`).
- **L4. An edit equal to the saved link after normalization stays "dirty".** Example: a watch URL is saved, and the user types the `/live/<same id>` form. The API returns a 200 no-op, the toast says "Đã lưu link trực tiếp", the key (saved url/label) does not change, so the input keeps the `/live` text and "Lưu" stays enabled. Fix: `setUrl(data.data.stream?.url ?? '')` after a successful save.
- **L5. The board icon refreshes only on the board's own poll.** The field invalidates `matchesKey`, but the board query is `[...scheduleKey(eventId), 'grid', sessionId]`. On a day other than today there is no poll, so the icon is stale until remount. The umpire field has the same pattern. Add `scheduleKey(detail.eventId)` to `invalidate` if it is cheap.
- **L6. `cache-tags.ts` is now 199 lines.** The next tag (04c-1) will cross the 200-line rule. This is a heads-up for the propagation merge.
- **L7. The pre-match copy reads oddly.** A SCHEDULED match with a livestream link shows "Xem video trận đấu" on the facade; this is per spec. The card's aria-label says "Có link xem trực tiếp" even for replays on OFFICIAL matches. See Q2.

## UI findings (`ui-consistency:verifying` is not callable from this agent, so the check was done by hand against the checklist and sibling files)
- **U1 = M3** (desktop list or table without the icon). Medium.
- **U2. A long label can overflow at 390 px.** `match-stream-panel.module.css` `.label` has no `overflow-wrap`. A 60-character label without spaces is about 450 px wide at 14 px, which exceeds the 358 px content width and causes horizontal scroll. Siblings (`match-scoreboard`, `match-sidebar`, `match-path`) use `overflow-wrap: anywhere`. Low.
- **U3. The admin field has no visible caption.** Once a link is saved, the drawer header shows a bare URL input under the umpire select, and the placeholder disappears. The umpire select at least shows a name. Suggestion: `prefix={<VideoCameraOutlined />}` (or `addonBefore="Link trực tiếp"`) to tie it to the board icon. Low.
- **U4. Focus is lost after the facade is activated** (existing `VideoEmbedFacade` behaviour, same on video pages): the button unmounts, the iframe has no focus, and keyboard users land on `body`. Not a regression. Low/info.
- **U5. M2's error placement** (label errors mark the URL input). Covered above.
- Checked OK:
  - Contrast of `--color-data` #0F285D: about 14.2:1 on #FFFFFF (`--color-surface`) and about 13:1 on #F5F5F5, so it passes 3:1 for non-text and 4.5:1 for text.
  - Keyboard: the facade has a 3 px `--color-data` outline through the panel-scoped rule. The fallback link has a 2 px outline, and `.btn-primary` uses the global ring. The board icon has `tabIndex=0` and a `Tooltip` with `trigger={['hover','focus']}`, the same as the existing busy badge.
  - Layout: 390 px gives a full-width panel and a 16:9 facade (`min(100%, 960px)`). From 768 px the panel is centered with max 960, matching the meta row.
  - With no stream, nothing renders (no wrapper or empty span) on the page, card and board.
  - Admin field: `maxWidth 320` and gap 4, the same as the umpire select. It is gated with `useCan('matches','amend')`, so it is hidden for umpires.
  - i18n `match.stream.*` exists in vi and en (parity test green).
  - `rel="noopener noreferrer" target="_blank"` is on both anchors.
  - The label is rendered as a React text node in both apps. `<img onerror>` was stored as text and is never parsed as HTML.

## Focus-area verification
1. **URL safety.** All of these are rejected:
   - schemes other than https (including `javascript:`), userinfo (also via `%2F@`), ports and unlisted hosts;
   - trailing-dot hosts such as `www.tiktok.com.` (false negative, harmless);
   - look-alikes (`tiktok.com.evil.test`, punycode `xn--…`);
   - `\`/`//` tricks, which WHATWG parsing normalizes before the host check.

   Fullwidth `ｗｗｗ.tiktok.com` and uppercase forms normalize to the real host and are stored normalized, which is safe. The iframe is built only for `embed` from `parseVideoUrl` on read. A host removed from `VIDEO_EMBED_HOSTS` degrades to a link (e2e-tested). CSP files are untouched. Length: see M1.
2. **API.**
   - `matches.amend`: UMPIRE gets 403.
   - The `FOR UPDATE` lock is taken before the read. Only the Match row is locked, so there is no lock-order risk.
   - `Match.version` is not bumped. This is safe for optimistic concurrency because score writes compare `version`, which this write never moves, and Prisma updates only the listed columns, so neither write overwrites the other.
   - The admin drawer reads the header from `latest` (`match-drawer-body.tsx:148`) and the tie drawer from props, so the field follows refetches without a version bump. The P30e "stale base" trap does not apply.
   - BYE returns 409. An unchanged value gets no write, audit or enqueue. Audit uses `match.stream.set`. The route-tag rule is present and the coverage e2e is green. The enqueue goes through `CommittedWriteRunner`, after commit, with warnings.
3. **Public contract.** `hasStream` and `stream` are omitted when null. The whitelist test (`public-matches` `sortedPaths`) is green. Cards (list, schedule, groups, team, player, strip) carry `hasStream`, and only the detail has `stream`.
4. **Migration `20261207130200`.** It is additive: two nullable TEXT columns plus two CHECKs, with no default, so the ALTER is metadata-only; the CHECK scan sees only NULLs. The applied checksum equals the sha256 of the file (`0cb40f4f…a7fc`). Rehearsal on `kamito_tt_w1p37b_test` (target verified `_test`):
   - (a) A real seeded world was created (20 matches), and match #10 got a link through the API (`streamUrl`/`streamLabel` set, count of matches with a link = 1).
   - (b) In one transaction: the rollback SQL ran (both constraints dropped, both columns dropped, 1 `_prisma_migrations` row deleted). The catalog showed no `stream%` columns, still 20 matches, and the linked row intact (id, matchNo 10, SCHEDULED). A sentinel then rolled the transaction back.
   - (c) After the rollback, the link was still there (`https://www.youtube.com/watch?v=Abcdef_1234`, "Kênh VTTF").
   - (d) A committed rollback was then run on the clean DB (0 matches). `migrate status` listed the migration as pending, `migrate deploy` re-applied it, `migrate diff --from-config-datasource --to-schema` gave "empty migration", and `migrate status` said up to date.
5. **Hot files.** All edits are small and line-adjacent: contract +11, cache-tags +2, route-tag +1, audit label +1, i18n +6×2, card +2, page +2, board card +9/-1, match-types +2. Conflict-friendly.
6. **Rules.** All files are kebab-case. The largest new file is 142 lines (e2e) and the largest new source file is 74 lines. No code was deleted (7 removed lines, all replaced in place: imports and a controller list). With no link, default behaviour is identical to before.

## Tests run (all on `_test` DB `kamito_tt_w1p37b_test`)
- `pnpm turbo run lint typecheck --filter '...[main]'`: **17/17 green** (1m18s).
- Targeted: `match-stream-url.test.ts`, `match-stream.e2e-spec.ts`, `cache-tags-coverage`, `public-matches`, `match-results` e2e: **5 files, 48 tests, green**.
- Scratch probe (scratchpad, worktree untouched): edge-case PUTs plus the transactional rollback with a linked match (results above).
- `pnpm turbo run test --filter '...[main]'`:
  - First, parallel run: the only failure was the worker test `registration-payment-expiry.test.ts`, which timed out at 5000 ms while the API e2e suite was loading the same DB. 04a does not touch the worker. Turbo then stopped the run.
  - Rerun with `--continue --concurrency=1`: **12/12 tasks green**. api 269 files passed + 1 skipped (pre-existing), client 77, shared 47, competition-engine 48, ranking-engine 3, worker 23.

## Recommended actions
1. M1: check length after normalization in `parseMatchStream` and add an e2e case.
2. M2: show `errors.streamUrl` and `errors.streamLabel` inline on the right input.
3. M3: add the stream icon to `MatchTable` (and optionally the schedule table).
4. M4: lead decision. Accept the Facebook live, share and YouTube channel-live forms (link-only or rewritten), the `/live/<id>/` trailing slash and `vm.tiktok.com`.
5. L1 to L5, U2 and U3 as follow-ups, or in the same fix commit if they are cheap.

## Unresolved questions
- Q1. M4 scope: should Facebook `/share/…`, YouTube `/@handle/live` and `vm.tiktok.com` be link-only, or should they stay rejected?
- Q2. Copy for a SCHEDULED match with a link (pre-match livestream announcement): keep "Xem video trận đấu", or use "Xem trực tiếp"? The spec says watchVideo for anything other than LIVE.
- Q3. L1: should `match.stream` purge player pages (and drop `event-<slug>`), or is TTL staleness accepted?

## Re-review (fix round 1)

Range `cc1f437..776c7b3` (code `ed1ecf8`). **Score: 9/10.** Every Medium is fixed, the lead decisions are implemented as specified, and the probe found no new bypass. Only Low items remain.

### Earlier findings, verified
| Finding | Verdict |
|---|---|
| M1 500 on long normalized URL | Fixed. `parseMatchStream` checks `result.url.length <= 2048` on the final value in every branch (link-only, YouTube/Facebook rewrite, `parseVideoUrl` normalizedUrl). The stored value is ASCII after normalization, so the JS length equals Postgres `char_length`. A 3000-digit FB `?v=` returns null (422 path). |
| M2 admin field errors | Fixed. `streamFieldErrors` reads `ApiError.errors.streamUrl/streamLabel` and falls back to `problem.text` only when no field message exists. `run()` returns `MatchWriteResponse`, so `result.data.stream` is the stored value and the reset after save is correct. A clear (null) resets to empty. |
| M3 desktop icon | Fixed in `MatchTable` (events/:slug/matches and team page) and `SessionTableSchedule`. Tags cover both: the team page fetches with `event` + `schedule` tags, and the matches list fetches with `schedule`. Both are in `matchStreamTags`. |
| M4 link forms (lead decision) | Implemented as decided. Probe of 27 inputs: link-only branches return `embed: null` by construction, and the read path re-runs the same `classify`, so no stored link-only URL can become an iframe. Host matching is exact (`facebook.com.evil.com`, `vm.tiktok.com.evil.com`, `web.`/`m.facebook.com/share`, `music.youtube.com/@x/live` are all null). Paths are anchored (`/share/v/x/extra`, `/share/p/`, `/@x/live//`, `/live/<id>//`, encoded `%2F` in a handle are null). `/watch/live/?v=` still goes through `parseVideoUrl` with `allowedHosts`, so non-numeric or short ids are rejected. |
| L1/Q3 tags | Fixed. `match-stream-tags.ts` adds `player-<slug>` from `loadMatchTagContext`, which emits both the legal slug and `publicPlayerSlug(id)`. |
| L3, L4, L5, L7/Q2, U2, U3 | Fixed. The copy is "Xem trực tiếp" unless OFFICIAL. No i18n key was added or removed, and the client unit suite including the parity test is green. |

### Remaining findings (all Low)
- **L-r1. `YOUTUBE_CHANNEL_LIVE_PATH` uses `\p{L}\p{N}`, but `url.pathname` is percent-encoded, so non-ASCII handles never match.** `https://www.youtube.com/@kênhvttf/live` returns null (probe), while YouTube does allow Vietnamese handles. Either test `decodeURIComponent(url.pathname)` (and keep rejecting `/` after decoding) or document that only ASCII handles are accepted. This is not a bypass.
- **L-r2. The camera icon prints on the paper schedule.** `SessionTableSchedule` has print rules (`@media print`), and the icon has no meaning on paper. Add `.stream { display: none }` inside the existing print block.
- **L-r3 (pre-existing, informational).** `www.` is stripped before the host check, so `https://www.vm.tiktok.com/...` is accepted as link-only. It is harmless (TikTok domain, no iframe).
- **UI note (not verified in a browser).** The icon sits inline after the inline-flex `StatusPill` with `vertical-align: middle` and a 6 px gap, while the sibling `.note` / `.detail` lines are block elements. The structure is consistent with the card. Pixel alignment at 1440 was not checked because no browser run was allowed. `MatchTable` only renders at 1024 px or wider, so 390 px applies only to the schedule table, where the icon follows the LIVE badge inline inside the existing scroll region.

### Tests run (process-only `kamito_tt_w1p37b_test`, schema up to date)
- API: `match-stream-url.test`, `src/modules/revalidation/*`, `match-stream.e2e-spec`, `cache-tags-coverage`: 8 files, 62/62 passed.
- Admin `match-stream-errors`: 4/4. Client unit (with env): 76 files, 435/435.
- `turbo lint typecheck` for api, admin and client: 11/11.
- Scratch probe (not committed): 27 URL forms through `parseMatchStream` (results summarized above).
