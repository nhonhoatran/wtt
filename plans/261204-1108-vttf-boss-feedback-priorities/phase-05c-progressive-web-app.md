# Phase 05c — Public site as an installable app (PWA) (Wave V5, item 5c)

**Status: merged into main `1ae447c`; V5 gate GREEN; desktop PWA Playwright 6/6 under production CSP enforce; physical install/Lighthouse/visual checks still open**

Cook: `/ck:cook --auto F:/wtt/plans/261204-1108-vttf-boss-feedback-priorities/phase-05c-progressive-web-app.md`
Blocked by: 01b on `main` (brand mark, icon generator, proxy icon exclusions). Worktree `F:/wtt-wt/v5-p05c`, branch `v5/p05c`. No migration.

## Context Links
- plan.md row V5 ("5c PWA"); gap analysis row **C11** ("Chỉ web responsive, chưa PWA → PWA → app riêng") in [gap analysis](reports/gap-analysis-261204-boss-notes-vs-code.md)
- Brand source: [phase 01b](phase-01b-vttf-brand-name-logo-and-favicon.md) — `packages/ui-tokens/src/brand-mark.ts` (`brandIconSvg`), `scripts/generate-brand-icons.mjs` (`buildBrandIcons`, `--check`), `apps/client/src/app/{icon.svg,apple-icon.png,favicon.ico}`
- Next 16.4.5 docs (read before coding, per `apps/client/AGENTS.md`): `apps/client/node_modules/next/dist/docs/01-app/02-guides/progressive-web-apps.md`, `.../03-file-conventions/01-metadata/manifest.md`
- CSP: `apps/client/src/lib/content-security-policy.ts`; `docs/public-site-cache-seo-security.md#content-security-policy`; CI runs client e2e with `CSP_MODE=enforce` (`docs/deployment-e2e-testing.md`)
- Proxy: `apps/client/src/proxy.ts` (locale redirect for any non-excluded path; HTML gets `private, no-store`)
- Live score: `apps/client/src/app/api/live/[slug]/[matchNo]/route.ts` (`no-store`), `components/common/auto-refresh.tsx` (probe `/api/health`, `router.refresh()`)
- Settings pattern: `packages/shared/src/public-site-display-settings.ts`, `app-setting-registry.ts`, `apps/api/src/modules/public-events/public-site.query.ts`, `packages/shared/src/public-site-contract.ts`
- Docker: `docker/client.Dockerfile` (copies `.next/standalone` and `.next/static` only, no `public/` today)
- UI checklist: [ui-consistency-checklist-p05c.md](ui-consistency-checklist-p05c.md)

## Overview
Priority P2 · status implementation merged; operational acceptance pending · effort M (~9 h).
Visitors can add the public site to the home screen and open it full screen with the VTTF icon. A small service worker keeps build assets for speed and shows an offline page when the network is gone. It never stores pages, live scores, account, or payment data. Everything sits behind one admin switch, default **off**, so a deploy changes nothing until ops turns it on.

## Key Insights
- **Next has no built-in service worker.** Its PWA guide covers the manifest only and points to Serwist for offline. A hand-written worker of about 120 lines does what we need with no new dependency (KISS). Serwist would precache Next build output and add a webpack/turbopack build step we do not want.
- **`app/manifest.ts` cannot be switched off.** Next links a file-convention manifest on every page automatically. So the manifest is a route handler at `/manifest.webmanifest` (404 while off), and `generateMetadata` adds `manifest` only when the switch is on.
- **CSP blocks the worker under `enforce`.** `worker-src` falls back to `script-src`, which has `'strict-dynamic'`, and that makes the browser ignore `'self'`. Registering `/sw.js` would fail in CI (`CSP_MODE=enforce`). Fix: add `worker-src 'self'` and `manifest-src 'self'` to `pageCsp`. Both are additive.
- **The proxy redirects unknown root paths to `/vi/...`.** `/sw.js`, `/manifest.webmanifest`, `/offline.html` and `/pwa/*` must be excluded in the matcher, the same way 01b excluded `icon.svg`.
- **Pages are already `private, no-store`, and live data is `no-store`.** The worker uses an allowlist (only hashed `/_next/static/*`, the brand icons, and the offline page go into the cache). Everything else is not intercepted, or for page navigations it goes network-first with no storage. Stale live scores, account pages, payment pages, and RSC payloads cannot end up in the cache.
- **`/_next/static/*` files are content-hashed and immutable.** Cache-first is safe across deploys, and an old tab keeps its chunks. Without HTML in the cache there is no "stale app shell" problem. The update flow is therefore `skipWaiting` + `clients.claim` + an update check when the app comes back to the foreground. There is no "new version, reload" banner (YAGNI).
- **A failed config read must not unregister.** If the API is down, the public config falls back to defaults (off). A naive registrar would then remove the worker during every API hiccup. The switch is read as three states: `on`, `off`, or `unknown`. `unknown` does nothing, and `/sw.js` answers 503 so the browser keeps the installed worker.
- **Lighthouse 13 (pinned) has no PWA category.** It was removed in Lighthouse 12. Installability is checked in Playwright through Chromium CDP `Page.getInstallabilityErrors` (expect `[]`). The existing `audit:lighthouse` still guards performance, accessibility and SEO with the switch on.
- `docker/client.Dockerfile` does not copy `apps/client/public` (there is no such folder today). PNG icons for the manifest need a `public/` folder plus one `COPY` line. Next standalone does not copy `public/` by itself.
- **Admin umpire page: deferred.** The admin is a static nginx SPA (`index.html` is fixed, `Cache-Control: no-store`), and `/umpire/matches/:id` sits outside `AdminLayout`. A manifest there cannot follow the AppSetting switch without extra runtime plumbing. The offline point queue from 04c-2 already lives in `localStorage`, so a worker adds nothing for umpires. Umpires can use the browser's "Thêm vào màn hình chính" today. A follow-up (5c-2) is listed below.

## Switch
| Key | Type / default | Group | Read by | Effect |
|---|---|---|---|---|
| `site.pwa.enabled` | boolean, **false** | display | API `/site` → `pwa.enabled` → layout metadata, `PwaRegistrar`, `/sw.js`, `/manifest.webmanifest`, footer install button | true = manifest link + `theme-color` + Apple web-app meta, worker registered, footer "Cài ứng dụng". false = today's site exactly. Any already-installed worker retires itself and its caches are deleted on the next visit |
| `site.pwa.shortName` | string ≤ 12, **''** | display | manifest `short_name`, Apple `apple-mobile-web-app-title` | '' = use `site.name` vi |

Admin label/description (Vietnamese, shown on `/settings`):
- `site.pwa.enabled`: label "Cho cài site như ứng dụng (PWA)". Description: "Bật thì người xem thêm được site ra màn hình chính điện thoại và mở như ứng dụng; khi mất mạng sẽ thấy trang báo ngoại tuyến. Tắt thì lần mở trang kế tiếp sẽ gỡ phần đã cài."
- `site.pwa.shortName`: label "Tên ngắn dưới biểu tượng ứng dụng". Description: "Tối đa 12 ký tự. Để trống thì dùng tên site."

## Requirements
- F1 Manifest `/manifest.webmanifest` (`application/manifest+json`): `id` `/`, `start_url` `/` (the proxy picks the locale), `scope` `/`, `display` `standalone`, `lang` `vi`, `name` = site.name vi, `short_name` per switch, `theme_color` = `tokens.color.ink` (header bar), `background_color` = `tokens.color.surface`, icons: `/pwa/icon-192.png`, `/pwa/icon-512.png` (`purpose: any`), `/pwa/icon-maskable-512.png` (`purpose: maskable`), `/icon.svg` (`sizes: any`). 404 while off, 503 while unknown.
- F2 Head when on: `<link rel="manifest">`, `<meta name="theme-color">`, `apple-mobile-web-app-capable`/`-title`/`-status-bar-style` (via Next `appleWebApp` metadata). The existing `apple-touch-icon` from 01b is reused. When off, the head is byte-identical to today apart from the CSP header change.
- F3 Worker `/sw.js` (scope `/`, `Cache-Control: no-cache`, `Service-Worker-Allowed` not needed):
  - same-origin GET to the allowlist → cache-first into `vttf-static` (cap 200 entries, oldest trimmed);
  - GET navigation → navigation preload / network; only on a **network error** (not on 4xx/5xx/429) → cached `/offline.html`;
  - everything else (`/api/*`, RSC/prefetch fetches, POST, cross-origin media, query-string page loads) → not intercepted.
  Only `response.ok && response.type === 'basic'` responses are stored.
- F4 Offline page `/offline.html`: static, bilingual (vi first), no script, brand icon, "Thử lại" link (`href=""` reloads the requested URL). Its own CSP header: `default-src 'none'; img-src 'self'; style-src 'unsafe-inline'`.
- F5 Update: worker cache names carry a hash of the worker source + offline HTML. On activate it deletes `vttf-*` caches it does not own (except `vttf-static`, which is kept across versions). `skipWaiting` + `clients.claim`. The registrar calls `registration.update()` on `visibilitychange` → visible, at most every 30 min.
- F6 Retire: when the switch is off, `/sw.js` serves a retire worker (activate → delete `vttf-*` caches → `registration.unregister()`, no fetch handler). `PwaRegistrar` with `off` unregisters any `/sw.js` registration and deletes `vttf-*` caches.
- F7 Footer install button (on, and not already standalone): Chromium `beforeinstallprompt` → native prompt; iOS Safari / other browsers → inline help text. Hidden in standalone mode and in print.
- NF: no new runtime dependency; worker registered only in production builds (`next dev` untouched); each new file ≤ 200 lines; icons come from the 01b brand source (DRY, `--check` covers them).

## Architecture
```
AppSetting site.pwa.* ─▶ PublicSiteQuery.config() ─▶ GET /public/site { pwa: { enabled, shortName } }
                                                      │ (Redis/tag `settings`, revalidated on PUT)
client getSiteConfig() ─▶ lib/pwa/pwa-config.ts getPwaState(): 'on' | 'off' | 'unknown' (+ shortName, siteName)
   ├─ [locale]/layout.tsx generateMetadata/generateViewport: manifest, appleWebApp, themeColor only when 'on'
   ├─ [locale]/layout.tsx <PwaRegistrar state=…/> (client): on → register('/sw.js',{scope:'/',updateViaCache:'none'})
   │                                                 off → unregister + caches.delete('vttf-*'); unknown → noop
   ├─ SiteFooter <InstallAppButton/> when 'on'
   ├─ app/manifest.webmanifest/route.ts ─ lib/pwa/web-app-manifest.ts (pure builder)
   ├─ app/sw.js/route.ts ─ lib/pwa/service-worker-script.ts (active | retire source; embeds pwaRequestPolicy.toString())
   └─ app/offline.html/route.ts ─ lib/pwa/offline-page-html.ts
Browser worker fetch ─▶ pwaRequestPolicy(url, method, mode, origin) ─▶ 'static' | 'navigate' | 'bypass'
```
Data flow per request kind:
| Request | Worker | Stored? |
|---|---|---|
| `/_next/static/**`, `/pwa/*.png`, `/icon.svg`, `/apple-icon.png`, `/favicon.ico` | cache-first | yes (`vttf-static`, ≤ 200) |
| `/offline.html` | precached on install | yes (`vttf-offline-<hash>`) |
| page navigation GET (`/vi/...`, `/en/account/...`, payment, sign-in) | network (preload); offline page on network error | **never** |
| `/api/**` (live, health, csp-report, revalidate), RSC (`?_rsc`, `RSC` header), prefetch, POST/server actions, cross-origin (API media, YouTube) | not intercepted | never |

Single source of truth: `pwaRequestPolicy` is a self-contained pure function (no imports, no closures). It is unit-tested in TS and embedded into the worker with `Function.prototype.toString()`, so the tested code is the code that runs.

## Related Code Files
**Create**
- `packages/shared/src/public-pwa-settings.ts` — `publicPwaSettings` (`enabled`, `shortName`; `z.string().trim().max(12)`, editor `text` maxLength 12 optional)
- `packages/shared/src/public-pwa-settings.test.ts`
- `apps/client/src/lib/pwa/pwa-request-policy.ts` — pure policy + `PWA_CACHE_PREFIX = 'vttf-'`, `STATIC_CACHE`, `STATIC_CACHE_LIMIT = 200`
- `apps/client/src/lib/pwa/service-worker-script.ts` — `activeWorkerSource(offlineHash)`, `retireWorkerSource()`
- `apps/client/src/lib/pwa/offline-page-html.ts` — `offlinePageHtml()` + `OFFLINE_PAGE_PATH`
- `apps/client/src/lib/pwa/web-app-manifest.ts` — `buildWebAppManifest({ siteName, shortName })`
- `apps/client/src/lib/pwa/pwa-config.ts` — `getPwaState()`
- `apps/client/src/app/sw.js/route.ts`, `apps/client/src/app/manifest.webmanifest/route.ts`, `apps/client/src/app/offline.html/route.ts` (pattern: `app/sitemap.xml/route.ts`)
- `apps/client/src/components/pwa/pwa-registrar.tsx`
- `apps/client/src/components/pwa/install-app-button.tsx`, `install-app-button.module.css`
- `apps/client/public/pwa/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (generated)
- `apps/client/tests/unit/pwa-request-policy.test.ts`, `service-worker-script.test.ts`, `web-app-manifest.test.ts`, `pwa-config.test.ts`
- `apps/client/tests/e2e/progressive-web-app.spec.ts`
- `plans/261204-1108-vttf-boss-feedback-priorities/ui-consistency-checklist-p05c.md` (written in planning)

**Modify**
- `packages/shared/src/app-setting-registry.ts` (import + spread `...publicPwaSettings`), `packages/shared/src/index.ts` (export if barrel lists files)
- `packages/shared/src/public-site-contract.ts` — `PublicSiteConfig.pwa: { enabled: boolean; shortName: string }` (top level, **not** inside `display`, to stay clear of display-setting lanes)
- `apps/api/src/modules/public-events/public-site.query.ts` — two more keys in `getMany`, `pwa` in result
- `apps/api/test/public-site.e2e-spec.ts` — whitelist `pwa.enabled`, `pwa.shortName`; defaults false/''
- `packages/ui-tokens/src/brand-mark.ts` — `BrandIconVariant` += `'maskable'` (full-bleed square, no `rx`, monogram inside the central 80 % safe zone); `brand-mark.test.ts`
- `scripts/generate-brand-icons.mjs` — three PNGs to `apps/client/public/pwa/`; `scripts/generate-brand-icons.test.mjs` (`--check` covers them)
- `apps/client/src/lib/content-security-policy.ts` — add `"worker-src 'self'"`, `"manifest-src 'self'"`; `apps/client/tests/unit/content-security-policy.test.ts`
- `apps/client/src/proxy.ts` — matcher exclusion `sw\\.js$|manifest\\.webmanifest$|offline\\.html$|pwa/`; `apps/client/tests/unit/proxy.test.ts`
- `apps/client/src/app/[locale]/layout.tsx` — metadata/viewport when on; render `<PwaRegistrar>`
- `apps/client/src/components/layout/site-footer.tsx`, `footer.module.css` — install button slot in `.bottom`
- `apps/client/src/i18n/vi.json`, `en.json` — new top-level `"pwa"` block appended at the end
- `apps/client/tests/e2e/support/content-settings.ts` — `withPwaEnabled(cms, value, fn)` (version-checked restore like `withPublicAccountsEnabled`)
- `docker/client.Dockerfile` — `COPY --from=build --chown=node:node /repo/apps/client/public ./apps/client/public`
- Docs: `docs/public-site-cache-seo-security.md` (PWA section, CSP directives, worker cache rules), `docs/public-site.md` (switch + ops runbook), `docs/project-changelog.md`

**Delete:** none. **Must not touch:** `next.config.ts` (headers for the worker are set in its route), `app-setting-registry` defaults of other keys, `auto-refresh.tsx`, the live route, any `kamito` identifier, the admin app.

### Shared files with parallel lanes (V5a draw reveal, club ranking table, tail-fix bundle)
| File | Our change | Conflict note |
|---|---|---|
| `packages/shared/src/app-setting-registry.ts` | +1 import, +1 spread line | settings registry: merge by hand if another lane adds a group |
| `packages/shared/src/public-site-contract.ts`, `public-site.query.ts`, `public-site.e2e-spec.ts` | new top-level `pwa` field | club ranking may add `display.*` fields; we avoid `display` |
| `apps/client/src/i18n/vi.json`, `en.json` | new `"pwa"` block at the end | i18n shared by all three lanes: append only, never reorder |
| `apps/client/src/app/[locale]/layout.tsx`, `site-footer.tsx`, `proxy.ts` | small additions | tail-fix bundle may touch; land 5c last or rebase |
| `tests/e2e/support/content-settings.ts` | new helper | append only |

## Implementation Steps
1. Read the two Next docs above and this file's checklist. Do `ui-consistency:finding-patterns` again only if the footer changed since 2026-12-08.
2. **Settings.** `public-pwa-settings.ts`:
   - `enabled: defineAppSetting({ key: 'site.pwa.enabled', group: 'display', schema: z.boolean(), defaultValue: false, editor: { kind: 'boolean' } })`
   - `shortName: defineAppSetting({ key: 'site.pwa.shortName', group: 'display', schema: z.string().trim().max(12), defaultValue: '', editor: { kind: 'text', maxLength: 12, optional: true } })`
   - Labels and descriptions as in Switch. Register them in the registry and add a test (keys, defaults, 13-char name rejected). The admin `/settings` renders both rows through the existing `boolean`/`text` editors, so no admin code is needed.
3. **API.** In `public-site.query.ts`, read both keys and return `pwa: { enabled, shortName }`. Add the e2e whitelist and default assertions.
4. **Icons.** Add `brandIconSvg('maskable')` to `brand-mark.ts`: viewBox 64, `rect` without `rx`, the 2×2 monogram scaled into x/y 6.4–57.6. Test: no `rx`, polygons inside the safe zone. In the generator, write `icon-192.png` and `icon-512.png` (monogram) and `icon-maskable-512.png` to `apps/client/public/pwa/`. Run the generator, commit the PNGs, and check that `--check` passes. Add the Dockerfile `COPY` line.
5. **Policy** (`pwa-request-policy.ts`, ≤ 60 lines). `export function pwaRequestPolicy(href, method, mode, origin, rsc)`:
   - non-GET or a different origin → `'bypass'`;
   - `mode === 'navigate'` → `'navigate'`;
   - `rsc` (header `RSC` or `?_rsc`) → `'bypass'`;
   - path starts with `/_next/static/` or `/pwa/`, or equals `/icon.svg`, `/apple-icon.png`, `/favicon.ico` → `'static'`;
   - else `'bypass'`.
   Self-contained body only (it is stringified).
6. **Offline page** (`offline-page-html.ts`):
   - inline `<style>` using token hex values imported at build time from `@kamito/ui-tokens` (interpolated into the string), `<img src="/icon.svg" alt="" width="64" height="64">`;
   - vi block: h1 "Không có kết nối mạng", p "Kiểm tra Wi-Fi hoặc dữ liệu di động rồi thử lại. Tỷ số trực tiếp chỉ cập nhật khi có mạng.", link "Thử lại";
   - en block below: "You are offline" / "Check Wi-Fi or mobile data and try again. Live scores update only when online." / "Try again".
   - `<html lang="vi">`, en block `lang="en"`.
   Route: `dynamic = 'force-static'`, headers `Content-Type: text/html; charset=utf-8`, `Cache-Control: no-cache`, CSP per F4, `X-Robots-Tag: noindex`.
7. **Worker source** (`service-worker-script.ts`, ≤ 150 lines). `OFFLINE_HASH` = sha256 (first 12 hex) of `offlinePageHtml()` + policy source.
   - `activeWorkerSource()`: `'use strict'` script with `const policy = ${pwaRequestPolicy.toString()}` and constants.
   - `install`: `caches.open('vttf-offline-'+HASH).add(new Request('/offline.html',{cache:'reload'}))`, plus the brand icons into `vttf-static`; `skipWaiting()`.
   - `activate`: `navigationPreload.enable()` when present; delete caches starting `vttf-` other than `vttf-static` and the current offline cache; `clients.claim()`.
   - `fetch`:
     - `'static'` → `caches.match` → else `fetch` + put when `ok && type==='basic'` + trim to 200;
     - `'navigate'` → `event.preloadResponse` ?? `fetch(request)`, `.catch(() => caches.match('/offline.html'))`;
     - `'bypass'` → return without `respondWith`.
     - Wrap every handler in try/catch, falling back to `fetch(request)`.
   - `retireWorkerSource()`: `install` → `skipWaiting`; `activate` → delete all `vttf-*` caches, `self.registration.unregister()`, then `clients.matchAll().then(c => c.forEach(w => w.navigate(w.url)))`, guarded to run once. No fetch listener.
   - Route `app/sw.js/route.ts`: `dynamic = 'force-dynamic'`. `getPwaState()`: `on` → active source; `off` → retire source; `unknown` → 503 `Retry-After: 60`. Headers `Content-Type: text/javascript; charset=utf-8`, `Cache-Control: no-cache, no-store, must-revalidate`, `Content-Security-Policy: default-src 'self'; script-src 'self'`, `X-Content-Type-Options: nosniff`.
8. **Manifest.** `buildWebAppManifest` (pure, typed `MetadataRoute.Manifest`). Route `dynamic = 'force-dynamic'`: `on` → 200 JSON with `Content-Type: application/manifest+json`, `Cache-Control: public, max-age=300`; `off` → 404 `no-store`; `unknown` → 503.
9. **Config.** `getPwaState()` calls `getSiteConfig()`: ok → `on`/`off` + `shortName` + `siteName`; throws/null → `unknown`. Unit test with a stubbed loader.
10. **CSP + proxy.** Add the two directives after `connect-src`, update the CSP unit test and the docs sentence. Extend the proxy matcher, and unit-test that `/sw.js`, `/manifest.webmanifest`, `/offline.html` and `/pwa/icon-192.png` are neither redirected nor rate-limited.
11. **Layout.** In `generateMetadata`, when `on`: `manifest: '/manifest.webmanifest'`, `appleWebApp: { capable: true, title: shortName || siteName, statusBarStyle: 'black-translucent' }`. Add `export async function generateViewport()` returning `{ themeColor: tokens.color.ink }` only when `on` (otherwise `{}`). Render `<PwaRegistrar state={state} />` after `ErrorTrackingInit`. The extra `getSiteConfig()` call is deduped by the existing tagged fetch cache.
12. **Registrar** (`pwa-registrar.tsx`, `'use client'`, renders `null`):
    - skip unless `'serviceWorker' in navigator` and `process.env.NODE_ENV === 'production'`;
    - `on` → `register('/sw.js', { scope: '/', updateViaCache: 'none' })`, then on `visibilitychange` call `reg.update()` (throttle 30 min);
    - `off` → `getRegistrations()`, unregister those whose `active?.scriptURL` ends with `/sw.js`, then `caches.keys()` → delete `vttf-*`;
    - `unknown` → nothing.
    - All errors are swallowed (`console.warn` only), so registration never breaks the page.
13. **Install button** (`install-app-button.tsx`, client):
    - Listen to `beforeinstallprompt` (call `preventDefault` and store the event).
    - Hide when `matchMedia('(display-mode: standalone)').matches` or `navigator.standalone`.
    - Click with a stored event → `prompt()`. Otherwise toggle a help line (`aria-expanded`/`aria-controls`): iOS (`/iPhone|iPad|iPod/` or iPadOS touch Mac) → `t.pwa.helpIos`, else `t.pwa.helpOther`.
    - Rendered by `SiteFooter` in `.bottom` only when `on` (prop `pwaEnabled`).
    - i18n `pwa` block:
      - vi: `install` "Cài ứng dụng"; `helpIos` "Trên iPhone/iPad: bấm nút Chia sẻ rồi chọn “Thêm vào MH chính”."; `helpOther` "Mở menu trình duyệt rồi chọn “Cài đặt ứng dụng” hoặc “Thêm vào màn hình chính”."
      - en: "Install app"; "On iPhone/iPad: tap Share, then “Add to Home Screen”."; "Open the browser menu and choose “Install app” or “Add to Home screen”."
14. **Tests** (below), then docs (cache/CSP section, ops runbook: "bật `site.pwa.enabled` → mở site trên Android Chrome, kiểm nút Cài ứng dụng; iPhone Safari Chia sẻ → Thêm vào MH chính"; rollback order). Then run `ui-consistency:verifying` against the checklist.

## Tests (test matrix)
| Level | File | Cases |
|---|---|---|
| Unit shared | `public-pwa-settings.test.ts` | keys, defaults false/'', 12-char ok, 13-char rejected, trimmed |
| Unit tokens | `brand-mark.test.ts` | maskable: no `rx`, polygons within 10 %–90 % box, token colours |
| Unit script | `generate-brand-icons.test.mjs` | `--check` passes with the 3 new PNGs; sizes 192/512/512 |
| Unit client | `pwa-request-policy.test.ts` | table: `/_next/static/chunks/a.js` static; `/pwa/icon-192.png` static; `/vi` navigate; `/vi/account` navigate; `/api/live/x/1` bypass; `/api/health` bypass; `/vi?_rsc=1` bypass; POST `/vi/contact` bypass; cross-origin static path bypass; `/vi/events/x` as fetch (not navigate) bypass |
| Unit client | `service-worker-script.test.ts` | active source parses (`new Function`), contains the policy body, `skipWaiting`, `clients.claim`, `navigationPreload`, cache prefix `vttf-`; retire source has **no** `fetch` listener and calls `unregister`; hash changes when offline HTML changes |
| Unit client | `web-app-manifest.test.ts` | required members, `short_name` fallback to site name, icon list incl. maskable, colours from tokens |
| Unit client | `pwa-config.test.ts` | ok+true → on; ok+false → off; loader throws → unknown |
| Unit client | `content-security-policy.test.ts`, `proxy.test.ts` | `worker-src 'self'`, `manifest-src 'self'`; 4 PWA paths pass the proxy untouched |
| API e2e | `public-site.e2e-spec.ts` | `/public/site` has `pwa {enabled:false, shortName:''}`; PUT shortName 13 chars → 422; PUT enabled true → `/site` reflects after revalidate |
| Playwright | `progressive-web-app.spec.ts` (Chromium desktop project only, serial, `--workers=1`, `CSP_MODE=enforce` in CI) | see below |
| Lighthouse | `pnpm --filter @kamito/client audit:lighthouse <home /vi>` with switch on | perf ≥ 85, a11y ≥ 90, SEO ≥ 95 unchanged (no PWA category in Lighthouse 13) |
| Manual (staging HTTPS) | owner/ops | Android Chrome install + launch standalone; iPhone Safari Add to Home Screen; offline airplane mode → offline page; switch off → next visit removes worker |

Playwright cases:
1. **Default off:** `/vi` has no `link[rel=manifest]` and no `meta[name=theme-color]`; `GET /manifest.webmanifest` → 404; `GET /sw.js` → 200 retire source; after load `navigator.serviceWorker.getRegistrations()` length 0; no CSP violation (existing CSP fixture).
2. **On** (`withPwaEnabled(cms, true)`):
   - manifest link present; `GET /manifest.webmanifest` → 200 `application/manifest+json`; every icon URL → 200 `image/png`/`svg`, no redirect;
   - `navigator.serviceWorker.ready` resolves; reload → `navigator.serviceWorker.controller` set;
   - CDP `Page.getInstallabilityErrors` → `installabilityErrors: []`.
3. **Never cached:** sign in a test visitor, visit `/vi/account`, a match page with live polling (`match-live-point-score` world), and `/vi/events/<slug>`. Then `caches.keys()` + `cache.keys()` URLs all match the static allowlist (no `/vi/`, `/en/`, `/api/`, `_rsc`). `response.fromServiceWorker()` is false for `/api/live/*`.
4. **Offline fallback:** `context.setOffline(true)`, `page.goto('/vi/news')` → heading "Không có kết nối mạng"; `setOffline(false)` → "Thử lại" loads the real page.
5. **Retire:** switch back off, reload twice → registrations 0, no `vttf-*` caches.
6. **Install button:** on → footer button "Cài ứng dụng" visible; click without a prompt event shows the help text (`aria-expanded=true`). Off → absent.

## Checks
```bash
cd /f/wtt-wt/v5-p05c && : "${PHASE_TEST_ENV:?path to a test.env whose DB ends in _test}" && set -a && . "$PHASE_TEST_ENV" && set +a && pnpm db:print-target
pnpm turbo run build --filter="./packages/*" && node scripts/generate-brand-icons.mjs --check && pnpm typecheck && pnpm lint
pnpm --filter @kamito/ui-tokens test && pnpm --filter @kamito/shared test && node --test scripts/generate-brand-icons.test.mjs
pnpm --filter @kamito/api exec vitest run test/public-site.e2e-spec.ts
pnpm --filter @kamito/client test
pnpm --filter @kamito/client build && CSP_MODE=enforce E2E_NEXT_MODE=start pnpm --filter @kamito/client test:e2e progressive-web-app.spec.ts site-chrome-and-seo.spec.ts content-security-policy.spec.ts match-live-point-score.spec.ts --workers=1
```
Tiered gate (owner rule 2026-12-07): affected specs only in the phase; the full browser run happens once before `main`.

## Todo List
- [x] Checklist p05c (planning)
- [x] Settings + registry + API `pwa` + e2e whitelist
- [x] Maskable variant + 3 PNGs + Dockerfile `public/` copy
- [x] Policy, offline page, worker source (active/retire), 3 routes
- [x] CSP directives, proxy exclusions
- [x] Layout metadata/viewport + registrar
- [x] Footer install button + i18n `pwa` block
- [x] Unit tests, API e2e, Playwright spec
- [x] Docs + changelog committed with implementation
- [ ] Lighthouse run with switch on (no retained measurement for this criterion)
- [ ] `ui-consistency:verifying`

## Success Criteria
- [x] Switch off: no manifest/theme-color/install button, manifest 404, retire worker and 0 service-worker registrations (Playwright case 1)
- [ ] Full pre/post HTML head identity beyond those assertions (not measured)
- [x] Switch on: Chromium reports no installability errors (case 2); manifest and icons load 200 without redirect
- [x] Case 3: stored cache URLs stay inside the static allowlist after `/vi/news`, `/vi/events`, `/vi/sign-in`, `/en` and `/api/health`; unit policy guards cover page/API/RSC bypass
- [ ] Browser coverage of authenticated account and live-score requests from the full planned case-3 matrix (not present in the current spec)
- [x] Offline navigation shows the bilingual offline page; online again loads the live page (case 4)
- [x] Switch off after on: worker and caches gone within two visits (case 5)
- [x] Client e2e with `CSP_MODE=enforce` shows no CSP violation from `/sw.js` or the manifest
- [ ] Lighthouse perf/a11y/SEO thresholds unchanged on `/vi` with the switch on
- [ ] Owner installs the site on one Android and one iPhone on staging (manual, recorded in the report)

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| CSP `strict-dynamic` blocks worker registration under enforce | H×H | explicit `worker-src 'self'`; CI e2e runs enforce; unit test on the directive |
| Cache poisoning / private data in cache | M×H | allowlist only (hashed static + icons + offline page); `ok && basic` only; navigations and `/api/*` never stored; Playwright case 3 audits cache contents |
| Stale live scores | L×H | `/api/live/*` and `router.refresh()` RSC fetches are bypassed (not intercepted), so behaviour equals today |
| Stale deploy (old shell after release) | L×M | no HTML cached; static assets are content-hashed; worker auto-activates; `updateViaCache:'none'` + `no-cache` on `/sw.js` + foreground update check |
| Buggy worker breaks navigation | L×H | every handler falls back to `fetch(request)`; switch off → retire worker; browsers re-check `/sw.js` on each navigation (`updateViaCache:'none'`) |
| API outage flips the switch to default off and unregisters everyone | M×M | three-state `unknown` → no-op; `/sw.js` 503 keeps the installed worker |
| Proxy redirects `/sw.js` to `/vi/sw.js` (registration fails) | M×H | matcher exclusion + proxy unit test |
| `public/` icons missing in the Docker image | M×M | Dockerfile `COPY`; Playwright on `next start` + a staging check of `/pwa/icon-512.png` |
| Cache growth on long-lived installs | M×L | `vttf-static` trimmed to 200 entries |
| iOS limits (no `beforeinstallprompt`, cache eviction after ~7 days unused) | H×L | help text for iOS; offline page is only a fallback |
| Parallel-lane merge conflicts (i18n, registry, contract, layout) | M×L | append-only edits, `pwa` outside `display`; land after V5a/club ranking or rebase |

**Rollback.** (1) Set `site.pwa.enabled` = false. Each visitor's next visit serves the retire worker and the registrar unregisters, so caches are gone. (2) Only after about 2 weeks, revert the code. If the code is reverted first, `/sw.js` goes to the proxy and gets a 307 to a 404, which browsers treat as a failed update and may keep the old worker. Data: none, because the settings rows just stay unused.

## Security Considerations
- The worker scope is `/` and same-origin only. It never reads or stores cookies, auth headers, or POST bodies. Cross-origin requests (API media, YouTube, error collector) are not intercepted.
- The session cookie (`__Secure-kamito-public.session_token`) is unaffected: account and payment pages stay `private, no-store` and are never cached by the worker.
- The worker and offline responses carry their own strict CSP and `nosniff`. The offline page has no script.
- Only ADMIN edits settings (existing guard). `shortName` is length-limited and JSON-serialised, so no HTML injection path. The manifest is served as JSON, not HTML.
- `/api/revalidate` stays internal-only (untouched). The new routes are outside the page limiter but are tiny, and the dynamic ones read the Redis-cached site config.

## Next Steps
- Ops runbook: turn on `site.pwa.enabled` on staging, install on Android + iPhone, then turn it on in production. Optionally set the short name to "VTTF".
- 5c-2 (deferred, owner question): admin umpire installable manifest (static `apps/admin/public/manifest.webmanifest`, `start_url` `/umpire`, no worker) if umpires ask for full-screen.
- Later, not planned: web push for "your match is next" (needs a VAPID key, a subscription table and consent). A native app (C11 second step) stays out of scope.

## Decisions (made in planning)
1. Hand-written worker, no Serwist/next-pwa (no dependency, no build plugin, allowlist easy to audit).
2. One switch `site.pwa.enabled` (default false) + `site.pwa.shortName` (default ''). Group `display`, stored outside `PublicSiteDisplay`.
3. Manifest as a route handler (switchable), not the `app/manifest.ts` file convention (always linked).
4. Allowlist caching; navigations network-only with an offline fallback on network error only (429/5xx pass through, so the proxy's `Refresh` header still works).
5. Auto-update (`skipWaiting` + `claim`), no reload banner, because HTML is never cached.
6. Three-state config (`unknown` = do nothing) and a retire worker as the kill path.
7. CSP gains `worker-src 'self'` and `manifest-src 'self'` unconditionally (additive, also needed when off for the retire worker).
8. `theme_color` = `tokens.color.ink` (matches the dark header); maskable icon added to the 01b generator.
9. Admin umpire installability deferred (not cheap behind a switch; the offline queue already exists).
10. Installability verified via Chromium CDP in Playwright; Lighthouse 13 has no PWA category.

## Unresolved questions
1. Should the owner want the install button in the header (more visible) rather than the footer? The plan uses the footer to keep the header untouched.
2. Is the 5c-2 admin umpire manifest wanted, and should it be controlled by the same switch?
3. Short name: is "VTTF" fine as ops' value (the setting default stays '')?
4. iOS status bar: `black-translucent` (dark header behind the clock) vs `default`. The plan picks `black-translucent` to match the ink header; it needs a check on a real iPhone.

## PM sync — 2026-12-09

Gate V5 proves all six desktop cases; mobile project skips these global-switch tests by design. The gate uses production client and CSP enforce. Real Android/iPhone install, airplane-mode behavior from an installed app, full visual checklist and PWA-on Lighthouse remain open; local browser coverage does not close them.
