# Code review — phase 09c sport field + terminology (2026-12-09)

Range: `1fb0ede..v9/09c` (d059604, 6c253cd, 900ea95, 2a0884a). 26 files, +325/-42. Score **9/10**. No Critical, no High.

## Verified
- Byte identity, whole dictionary (not only 16 keys): scratch node script re-implemented the `{@(\w+)}` fill, compared `JSON.stringify(main json)` with `JSON.stringify(fill(branch json))` per locale. **vi IDENTICAL, en IDENTICAL (key order too)**, 16 tokens each.
- Token never reaches `format()`: every `getDictionary` caller is server side; `format` regex `\{(\w+)\}` cannot match `{@…}`; no source file reads `vi.json`/`en.json` raw (only `get-dictionary.ts`; tests `match-stream-panel`, `i18n-keys`, `site-chrome-and-seo` read keys untouched by 09c).
- Consumers of the 16 keys: all event subpages via `loadEventPage` (board, draws, groups, info, matches, players, teams, overview) + match page via `match.event.sport`. Off-event users (home match-card, player profile, account `my-matches-section`, search) get default = table tennis (D6). Sitemap, OG/metadata (`page-metadata.ts` reads only `metaDescription`), `json-ld.ts`, live route, offline.html do not read the 16 keys.
- Cache key: memo `${locale}:${terms.sportName}`, bounded (unknown sport resolves before keying). Next/Redis: `sport?` optional in both contracts; old cached JSON → `undefined` → table tennis.
- Migration add-only (CREATE TYPE + ADD COLUMN NOT NULL DEFAULT), rollback SQL in comment and runbook; `migrate deploy` on `kamito_tt_w1p37b_test` = no pending.
- API: `z.enum(SPORTS).optional()` → 422 on `BADMINTON` (e2e). Admin form payload is built from an explicit field list, does not send `sport`.
- `fillSportTerms` uses `hasOwnProperty` (`{@toString}` stays as written); `isSport` uses `includes` (no prototype lookup).
- No existing code deleted; all touched files < 200 lines (max 172).
- Re-ran: shared `sport-terminology.test.ts` 6/6; client `sport-dictionary` + `i18n-keys` 7/7; api e2e `event-sport`, `public-events`, `public-matches` 21/21; typecheck api, client, admin clean. Browser suites and client build not run (lead).

## Critical / High
None.

## Medium
None.

## Low
1. `apps/client/src/i18n/get-dictionary.ts:17` memo key uses `terms.sportName`, plan R4 says `${locale}:${sport}`. Two future sports with the same display name in one locale would share a filled dictionary. Fix: export a `resolveSport(sport): Sport` from `sport-terminology.ts` and key on `${locale}:${resolveSport(sport)}` (still bounded).
2. `packages/shared/src/sport-terminology.ts:3` exports type `Sport`, `@kamito/db` exports enum `Sport`. A file importing both (api query, e2e) needs an alias. Harmless today; consider naming the shared type `SportCode` or document "import the type from shared".
3. Cross-event pages (home match-card, `/players/[slug]`, `account/my-matches-section.tsx:34`, search) always use table tennis words. Correct with one sport (D6). Add these explicitly to the 09c-2 list in the phase "Next Steps" (today only strip/account notes/SEO are named), since match-card shows `schedule.tableCode` per match from mixed events.
4. `docs/architecture-data-and-media.md:54` numbers the new migration "43", but the list omits the three V5/V8 migrations (`20261208130100`, `…130101`, `…140000`); real position is 46. Pre-existing gap, new entry repeats it. Fix: add the three missing lines, renumber.
5. Phase file step 7 and Success Criteria still say unknown sport → 400; code and test (correctly, repo convention) return 422. Update the phase text.

## Positive
- `Record<Sport, Record<SportLocale, SportTerms>>` makes a missing word set a compile error.
- e2e parity test `Object.values(Sport)` vs `SPORTS`.
- Before-strings copied from `main` into the unit test; "no `{@` left anywhere" guard.
- Minimal surface: detail select only, card select untouched, zero admin files.

## Unresolved questions
- None blocking. D3 (second sport, Vietnamese words) remains with owner.

**Status:** DONE
**Summary:** 09c is correct and backward compatible; table tennis text byte-identical across the whole vi/en dictionary; 5 Low items only.
**Concerns:** Browser suites and client build not re-run by reviewer.
