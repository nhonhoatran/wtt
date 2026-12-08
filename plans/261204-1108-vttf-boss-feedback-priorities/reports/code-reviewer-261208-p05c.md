# Code review: phase 05c, installable public site (PWA)

Range `main..v5/05c` (db43521..b190cad), worktree `F:/wtt-wt/v5-05c`. Reviewed 2026-12-08. This review only reads code. No code was changed.

**Score: 8.5/10.** No High findings. The switch-off path, the cache allowlist, the 3-state handling for an unreachable API and the self-removing worker are all correct. The open items are an iOS status-bar overlap, icon cache lifetime, and some small UI and accessibility points.

## Checks run
- Client vitest, 6 files (`pwa-request-policy`, `service-worker-script`, `web-app-manifest`, `pwa-config`, `content-security-policy`, `proxy`): 53/53 pass.
- **Does the policy function survive minification?** Checked in the built server chunk (`.next/server/chunks/_1s8qkzlzsuzn4._.js`). The function is minified to `function s(e,t,a,n,r){let s=new URL(e);if("GET"!==t||s.origin!==n)return"bypass";...}`. It has no free variables and no helper references, so `${s.toString()}` still produces a self-contained, valid function in `/sw.js`. `workerVersion` hashes the minified text, which is still stable for each build.
- The lead asked about a CSP `eval` report during e2e case 3. **This is not new: it also happens on `main`.** The chunk `.next/static/chunks/37s5fvtz4-mms.js` contains zod v4's JIT probe `try{return Function(""),!0}catch(e){return!1}`. That chunk is listed in `[locale]/sign-in/page_client-reference-manifest.js`, and case 3 visits `/vi/sign-in`. The `page` field is only the origin (`reportOrigin(documentURL)`), so the log line cannot point at a path. The PWA code contains no `eval`, `new Function` or string-to-code: the policy is spliced into the script text on the server, and the browser loads it as an ordinary script. The worker's own CSP (`default-src 'self'; script-src 'self'`) has no `report-uri`, so a violation inside the worker could not reach `/api/csp-report` at all.

## Focus checklist
| Area | Verdict |
|---|---|
| Switch off = today's site | OK. The footer's off branch is byte-for-byte the old markup (`site-footer.tsx:61`). `generateMetadata` returns the unchanged `base`, and `generateViewport` returns `{}`, so Next's default viewport is unchanged. The only change while off is the CSP string, which the spec accepts. |
| Worker never caches HTML, /api, live, account, RSC, POST, cross-origin, 4xx/5xx | OK. There is only one `cache.put`, and it is guarded by `response.ok && type==='basic'`. Navigations go network-only, and the offline page is used only on a thrown network error. The method and origin checks run before the `navigate` check. RSC requests are recognised by both the header and `_rsc`. |
| Self-removing worker when off | OK. In the retire source, `install` calls `skipWaiting`, and `activate` deletes the `vttf-*` caches, unregisters and reloads the windows. The registrar's off branch also unregisters and deletes the caches. |
| Unknown state (API down or old API without `pwa`) | OK. The registrar does nothing, `/sw.js` answers 503 (the browser keeps the installed worker), the manifest answers 503, and the footer and head behave as off. |
| CSP `worker-src` / `manifest-src` | Correct. `strict-dynamic` makes browsers ignore `'self'` in the `script-src` fallback. No existing blob or worker usage is affected (Sentry is loaded without Replay). |
| Proxy matcher | OK. The four paths are excluded and anchored, and `/vi/sw.js` still goes through the proxy. Removing the rate limiter from `/sw.js` and `/manifest.webmanifest` does not let one request trigger many API calls, because `getSiteConfig` is cached by tag. |
| Docker `public/` | OK. `public/` contains only `pwa/`, so the new `COPY` exposes nothing else. |
| i18n | Additive: one new top-level `pwa` block in each of vi and en. |
| Files < 200 lines | OK (largest changed code file: `footer.module.css`, 185). |

## Findings

### Medium
**M1. iOS standalone: `black-translucent` puts the header under the status bar.** `apps/client/src/app/[locale]/layout.tsx:74`. The client CSS has no `env(safe-area-inset-top)` (grep finds 0 matches) and no `viewportFit: 'cover'`. With `black-translucent`, the page is drawn from y=0 under the clock and notch, so the logo and menu button in the header sit under the status bar on every iPhone home-screen launch. This is the checklist item "dark status bar matching the header". Fix (simplest): `statusBarStyle: 'black'`, an opaque black bar with no overlap, close to the ink header colour. Alternative: keep `black-translucent`, add `viewportFit: 'cover'` in `generateViewport` (on only), and add `padding-top: env(safe-area-inset-top)` to the header. Check on a real device either way.

**M2. Unhashed icons stay in `vttf-static` forever, and FIFO trimming evicts the precached ones.** `service-worker-script.ts:540,565,579-582`; `pwa-request-policy.ts:526-527`.
- `/pwa/*.png`, `/icon.svg`, `/apple-icon.png` and `/favicon.ico` are served cache-first from `vttf-static`. That cache survives every worker version, and nothing revalidates it. Brand colours are still "pending design sign-off (Q10)" in `tokens.ts`, so a regenerated icon is likely, and installed visitors would never fetch the new one through the worker.
- `trim()` deletes the oldest entries first, and the four icons were precached first. After about 200 `/_next/static` entries (a few deploys), the icons are evicted, and the offline page then shows a broken `<img src="/icon.svg">` when offline.

Fix: precache the icons into the versioned offline cache (`OFFLINE_CACHE`) and answer them from there (it is rebuilt each version, never trimmed, and deleted with old versions). Keep cache-first in `vttf-static` only for `/_next/static/`. Alternatively, use stale-while-revalidate for the unhashed icon paths.

### Low
**L1. The retire worker reloads every open window.** `service-worker-script.ts:629-630`. When ops switches PWA off, a visitor with a half-filled registration or contact form in another tab loses the input. The spec asked for this, but it is not needed: the caches are already deleted and the registration is gone, so the next navigation is uncontrolled. Fix: drop the `client.navigate`, or restrict it to clients whose `focused` is false and `visibilityState` is `'hidden'`.

**L2. `beforeinstallprompt` can fire before hydration.** `install-app-button.tsx:313-323`. Chrome no longer requires a service worker for installability, so the event can fire as soon as the manifest is parsed, before the footer's `useEffect` attaches its listener. The button then shows the help text instead of the native dialog. It still works, but less well. Fix, if it matters after the staging test: capture the event in a small module-level listener registered when `pwa-registrar.tsx` is imported, store it in a variable, and let the button read it.

**L3. The "Thử lại" link on the offline page fails AA contrast.** `offline-page-html.ts:459`. It is white on `primary` #EC1E24 (4.4:1) at 16 px bold, which counts as normal text, so it needs 4.5:1. The checklist requires "contrast AA". Fix: use `color.primaryText` (#D71920, about 5.2:1) or `primaryStrong` as the background. Note that other site buttons also use `primary`, so this matches the site and is not a regression.

**L4. Some test assertions only search the source text.** `service-worker-script.test.ts`:
- "4xx/5xx returned as-is" is covered only by a comment in the source.
- "only one `.put(`" is a text grep.

A behaviour test with a stubbed `self`/`caches`/`fetch` would pin these:
- a navigation that receives 500 returns the 500;
- a thrown navigation fetch returns the offline page;
- a static 404 is not cached;
- a cross-origin request gets no `respondWith`.

Without it, a future edit like `catch` → `if (!res.ok) return offline` would pass the current tests. e2e case 3 also leaves out a signed-in `/vi/account` and a live-polling world (the developer disclosed this).

**L5. Docs gap.** `docs/public-site.md` has no ops runbook for the switch (the spec listed it). The content went into `docs/public-site-cache-seo-security.md` instead. This is acceptable, but the steps "set `site.pwa.shortName`=VTTF after enabling" and "wait about 2 weeks before reverting code" exist only in the developer's report.

**L6. Note on API order.** The sentence "Deploy API before or with the client" is correct: an old API means `unknown`, which does nothing. No action needed.

## UI consistency (checked by reading the code against `ui-consistency-checklist-p05c.md`)
| Item | Result |
|---|---|
| `<button type="button">`, not a link; `return null` when off, standalone, or before hydration; hidden in print | Pass (`install-app-button.tsx:330,337`; css `@media print`) |
| Footer: only the button slot added; wordmark, groups, sponsors and © unchanged | Pass |
| Registrar renders no DOM | Pass |
| Desktop: right of the © line, min-height 32 px, underline on hover, focus ring `--color-live` 2 px / 2 px | Pass (`footer.module.css` `.bottomInstall` row with space-between; button css) |
| Mobile: below the ©, left aligned, min-height 44 px | Pass |
| Help line: max-width 40em, `role="note"`, `aria-controls`/`aria-expanded`, same colour and size as the footer | Pass (colour and font are inherited) |
| Vietnamese copy matches the checklist exactly (button, iOS help with "Thêm vào MH chính", other-browser help, offline texts) | Pass |
| iOS detection (iPhone/iPad/iPod or iPadOS touch Mac) leads to the iOS help | Pass |
| Head when on: manifest link, theme-color #0A0A0A, apple-mobile-web-app-* | Pass. The status-bar overlap is M1. |
| Offline page: `lang="vi"` with an en block, one h1 plus one h2, decorative `alt=""`, 480 px card, padding 24/32, icon 56/64, h1 20/22 | Pass. Contrast is L3. |
| Settings label and description match the spec's Switch section | Pass |
| Staging device checks (iPhone, Android, maskable preview, axe) | Not verifiable from the code. Manual checks are still needed. |

## Recommended actions
1. M1: switch to `statusBarStyle: 'black'`, or add safe-area padding with `viewportFit: 'cover'`.
2. M2: move the icons into the versioned offline cache; cache-first in `vttf-static` only for `/_next/static/`.
3. L3: use `primaryText` as the background of the offline button.
4. L4: add a behaviour test for the worker with stubbed globals.
5. L1 and L2: optional, decide after the staging device test.

**Status:** DONE_WITH_CONCERNS
**Summary:** The PWA lane is solid: switch off equals today's site, the allowlisted worker never stores pages, API responses or RSC payloads, the unknown state does nothing, and the minified policy splice was checked in the built output. The CSP eval report comes from the existing zod probe on `/vi/sign-in`, not from the PWA code.
**Concerns:** M1 (iOS header under the status bar) and M2 (icons cached forever and later evicted) should be fixed before ops turns the switch on. They do not block merging, because the switch is off by default.
