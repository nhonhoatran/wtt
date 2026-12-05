# UI consistency check — V1 public client pages

Worktree `F:/wtt-wt/v1-int` (branch `v1/integration`), base `2646eaa`. I checked the code only. No page was rendered.
Checklists: p01a, p01c, p01b (client part only). I edited nothing.

## Differences found

None against the three checklists.

- **p01a match page**: The page now has `context.showSummary && <MatchSummary/>` and `context.showPath && context.rounds && <MatchPath/>`. When a block is hidden it is short-circuited out, with no wrapper, no empty `p` and no empty `h2`. This is the same pattern the column already uses (`m.games.length > 0 &&`, `m.tie.lineups &&`). The `MatchSummary` and `MatchPath` components and their CSS are untouched, and so are the sidebar, scoreboard, meta row, crumbs, `StatusPill` and `AutoRefresh`. The only renderer is still `page.tsx` (T1). The admin labels use straight quotes and Vietnamese, like `ranking-settings` "Sắp hết hạn". There is no new client copy.
- **p01c closed notice**: Its layout is the same as `verify-email`/`forgot-password`: `main#content.container` › `h1.page-title` › `p`. The sign-out form is a copy of the second form in `account-panel.tsx`: `styles.form`, hidden `locale`, `btn-outline` + `styles.button`, `copy.common.sending`, and an alert built from `p[role=alert].error`. The vi and en strings match the checklist table word for word. In the header, both account links (`accountBar`, `accountPanel`) are dropped by `&&` and nothing is left in their place. `.actions` is a flex row with `gap`, so no gap is left behind. The CTA returns `null` before it works out its state. The only links into account pages from outside them are the header and the CTA. The search ran over all of components/app/lib.
- **p01b logo**: `SiteLogo` follows the order logo → WORDMARK svg → text + `.mark`. The `.mark` bar shows only in the text branch. Sizes: `.logoImage` is max 36/200 on desktop and 28/140 on mobile, and `.logoWordmark` is 22 / 18. The image has `alt` = site name, and the svg has `role="img"` and `aria-label` = site name. The logo uses a plain `<img>` with width and height taken from the media, the same way the family's 10 other image sites write it. The icon colours `#EC1E24` and `#FFFFFF` equal the tokens `primary` and `surface`. `favicon.ico` holds 16, 32 and 48 px images, `apple-icon.png` is 180×180, and the proxy matcher skips `icon.svg` and `apple-icon.png`. Every `var(--…)` used in the changed CSS exists in `@kamito/ui-tokens/dist/tokens.css`.

## The whole set: the 7 account pages that show the notice

| | count |
|---|---|
| Pages | 7 (`sign-up`, `sign-in`, `verify-email`, `forgot-password`, `reset-password`, `account`, `account/register/[eventSlug]`) |
| Gate is the first statement after the params check, before `getPublicSession` or any loader | 7 / 7 |
| Closed state renders the same `PublicAccountsClosedNotice`, and the page's own meta title is kept | 7 / 7 |
| Also turn an API refusal (`PublicAccountsClosedError`) into the notice | 2 / 7 (`account`, `register`) |

That 2 of 7 is on purpose, not drift. These are the only pages that call account loaders. The checklist accepts the stale-config case under "Known edges": the other 5 pages show their form, and when it is submitted it shows `auth.common.accountsClosed` through the usual alert line. All 7 match each other. None is parked.

## True, but not this task's

- **Correction to the p01a checklist, line T3**: At base `2646eaa` there are 3 boolean settings in `packages/shared/src`, not 2: player, ranking and **tournament** (`tournament-settings.ts:70`). The conclusion doesn't change, because the same editor is reused.
- `header.module.css`: the mobile `.logoImage` rule repeats `width: auto` and `object-position: left center` from the base rule. This has no visible effect.
- `.logoImage` uses `object-position: left center`, which no checklist line mentions. It comes from the fix commit "left-align logo" and stays inside the agreed class.
- The logo `<img>` has neither `fetchPriority` nor `loading`. In the family, the 2 hero images that sit above the fold use `fetchPriority="high"` and the images further down use `loading="lazy"`. Leaving both off gives the browser's default eager load. The visible result is the same.

## Not evaluated (only rendering would show these)

- **p01a**: the column's actual vertical spacing when each block is hidden or shown, that the sidebar top doesn't move, the bottom space before the footer, and the 640 px switch between 2 columns and 1.
- **p01c**: the notice text wrapping at 375 px, any horizontal scroll, the sign-out button's height in pixels (`btn-outline` sets min-height 44 in its rule, but the result needs rendering), focus-ring visibility, axe, the HTTP status and `X-Robots-Tag` headers, and that the open state is pixel-identical to before.
- **p01b**: the svg's computed width from its viewBox at `height: 22px` with `width: auto`, vertical centring in the 56 px bar, how wide and square uploads fit inside the caps, how the 16 px favicon reads, and focus-ring contrast on the dark bar.
- **Admin side**: the `/settings` rows (p01a admin, and all of p01b admin) were not opened beyond the shared setting definitions.

Stylesheets the pages load: `@kamito/ui-tokens/tokens.css`, `app/[locale]/global.css`, the CSS modules (`header`, `auth-form` composing `contact-form`, `match-*`, `event-registration-cta`), and Archivo through `next/font/google`. That font is an external resource, so its metrics are not evaluated. Every class used in the changed regions has a rule I could find.

Cost (estimate, nothing rendered): 11 pages and components compared (1 match page, 7 account pages, header, logo, CTA with the event overview). About 50 project files opened and about 45 searches run. No other checker ran.
