# Code review — P01b VTTF brand (commit 13668bb, branch v1/p01b, parent 63d82fb)

Score 8/10. Verdict: approve after fixing I1 to I3. Each is a small edit. No critical issues.

## Verified OK
- TEXT branch renders the same DOM as before (`span.wordmarkText` + `span.mark[aria-hidden]` inside `Link.wordmark`). The WORDMARK default follows D5.
- No `kamito` identifier was renamed (no removed `kamito` lines in the diff). No file was deleted. The old sider letter square is kept in the TEXT branch.
- Media setting: `z.string().uuid().nullable()` blocks arbitrary URLs. The order is env ceiling first, then `assertReadyMedia`, then update. Unknown or PROCESSING ids get 422 on `value`. Only ADMIN can call it (`settings.update`).
- `/site` `display.logo` goes through `toPublicImage`, which returns only `url`, `width`, `height`, `alt` and `altEn`. It returns null when the media is missing or not READY. `/auth/me` adds only `logoStyle`, a public setting.
- a11y: the link name is the site name in every mode (svg `role=img` + `aria-label`, or img `alt`). The sider icon has `alt=""` and `aria-hidden`.
- CSP: client `img-src 'self' data: https:` covers the media CDN. The inline svg needs no CSP change. Admin has no CSP, and nginx `location /` serves `/favicon.svg`. Vite base is `/`.
- Proxy matcher: `icon\.svg$` and `apple-icon\.png$` are anchored right after the leading `/`, so only those exact root paths are excluded. `/vi/icon.svg` still matches (unit test).
- Tests: `withAppSetting` restores the value with an `updatedAt` guard, and only this test touches `site.logoStyle`. No existing client e2e or admin-browser test asserts the header site-name text or the admin title. Admin-browser `/auth/me` mocks have no `logoStyle` and fall back to WORDMARK. API vitest uses `fileParallelism: false`, so `public-site` `logo: null` cannot race `site-logo-setting`.
- Registry spread: no key collides with `logoStyle` or `logoMediaId`.
- Runs in the worktree: ui-tokens 15/15, client unit (site-logo, proxy, site-chrome) 25/25, `node --test scripts/generate-brand-icons.test.mjs` 4/4, `--check` passes. API e2e `site-logo-setting` + `public-site` 14/14 on `kamito_tt_w1p36c_test`.

## Important
- **I1 `--check` can pass without checking anything.** `scripts/generate-brand-icons.mjs:98` compares `fileURLToPath(import.meta.url)` with `process.argv[1]` as raw strings. Node realpaths the module URL but not argv[1]. Run through a junction, symlink or `subst` drive, `main()` never runs and the script exits 0 with no output. I reproduced this with a scratch junction to the worktree. The test at `scripts/generate-brand-icons.test.mjs:32-35` checks only the exit status, so it would also pass. Fix: `pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url` (`import.meta.main` needs Node 24.2, but engines allows >=24.0). Also have the test assert stdout contains "up to date".
- **I2 Exact pixel match will likely fail on other platforms.** `generate-brand-icons.mjs:41-44` compares the decoded RGBA buffers byte for byte. The committed PNG/ICO files were rendered on Windows. CI runs this check on ubuntu-24.04 through the root `pnpm test` (`package.json:13`, `ci.yml:149`). librsvg/cairo rasterising plus libvips SIMD resizing are not guaranteed to give identical pixels on another OS or CPU; sharp's own test suite compares with a similarity threshold for this reason. Not verified on Linux. Fix: allow a small per-channel difference (for example max |Δ| ≤ 4 and mean ≤ 0.5), and add a PNG drift case to the test. Today the drift test covers SVG only.
- **I3 Uploaded logo is boxed and centred.** `header.module.css:63-68`: the `width=320` attribute gives a non-auto CSS width, so `max-width: 200px` fixes the box at 200 px wide, `max-height` clamps it to 36 px, and `object-fit: contain` centres the image inside that box. A 4:1 logo starts about 28 px to the right of the gutter. A square logo sits about 82 px in. The home-link click area is 200 px wide either way. Fix: add `width: auto` (both dimensions auto applies the CSS 2.1 ratio-preserving constraint), or at least `object-position: left center`. Same in the mobile rule.

## Low / nit
- N1 `admin-settings.controller.ts:39` has no purpose check, so any READY media (sponsor logo, player photo) can be set as the site logo through the API. ADMIN-only, and the variants are already public. Optional defence in depth: require `purpose === def.editor.purpose`.
- N2 `admin-layout.tsx:25-28` never resets the title. After SPA logout or session expiry, `/login` keeps "VTTF · Quản trị giải đấu", which contradicts the checklist line "login page keeps 'Quản trị giải đấu'". Fix: an effect cleanup that restores `BRAND_TAGLINE`.
- N3 `site-chrome-and-seo.spec.ts:42`: `href` matching `/icon/` is already satisfied by `/favicon.ico`. Assert `link[rel="icon"][type="image/svg+xml"]` instead.
- N4 Size: `site-chrome-and-seo.spec.ts` is 215 lines (declared) and `header.module.css` is 281 lines (254 before this commit).
- N5 The phase file's Success Criteria ("pages look the same") and its Tests line ("header still shows the site name text by default") are out of date after D5 / Session 2. Note this in the phase file.

## Unresolved questions
- Is I2 acceptable to confirm by the first CI run, or should someone run `--check` on Linux (WSL/Docker) before landing?
