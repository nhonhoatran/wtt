# Phase 11 — Client UI components: my players, my registrations, register form, event CTA (Wave 1)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-11-client-account-ui-components.md`
Blocked by: P02, P03. Parallel with P04–P10, P12, P13.

## Step 0 (mandatory, first)
**Run `ui-consistency:finding-patterns`.** The lead runs it and pastes the checklist below before hand-off. Do not start step 1 without it.
**UI checklist (ui-consistency:finding-patterns).** The work is checked as three regions. The kind was decided per region by what each renders, because the project has no word for any of them; the names are mine. Bound: apps/client + packages/ui-tokens. Theme: `@kamito/ui-tokens/tokens.css`, imported in `app/[locale]/layout.tsx`; there is no DESIGN.md. Read 2026-11-29.
- **Record list with status:** the reference is `EventListRow`, chosen at level 7 because `event-month-list` imports it. 7 record-card collections were considered and all 7 counted: event-list-row, event-card, match-card, article-card, video-card, sub-event-cards, and the champions list on the overview page.
- **Submitting form:** the 8 form files from phase-07's checklist (contact + 7 auth), not counted again. They were checked against the code on 2026-11-29 and still hold.
- **Event-page CTA:** counted over the neighbouring positions on the overview.

The page holder and order stay as phase-07 has them: `<main id="content" className="container">`, `h1.page-title`, then AccountPanel. The new sections come after AccountPanel in reading order. Links still use `.text-link`, also from phase-07.

- [x] section — `<section aria-labelledby={id}>` + `<h2 id className="section-title">`; item names one level down as `<h3>`. Settled by the majority on `.container` content pages. `.section-title` is used in 10 files, including the 4 sections of players/[slug]. `SectionHeading` is used in 6 files, all on the hero pages (overview, home and their children), and on no content page. Search: `className="section-title"|<SectionHeading` over apps/client/src.
- [x] record list — `<ul>` (list-style none, grid gap 12px, as in event-overview `.subEvents`/`.champions`), with each `<li>` holding an `<article>` card. This is the majority: 5 of 7 files use an `<article>` (event-list-row, event-card, match-card, article-card, video-card); 2 make the `<li>` itself the card (sub-event-cards, overview champions). Card values come from tokens: `1px solid var(--color-border)`, `var(--radius-card)` (16 files), `var(--color-surface)`. Padding has no convention: 16px, 20px and 16px 20px appear in 2 files each, and the newest commit (1ca5582) has both 16 and 20. The reference's `16px 20px` decides (level 7). Names and notes get `overflow-wrap: anywhere` so nothing overflows at 390px (event-list-row `.name`, event-sidebar `dd`). An empty list uses `<EmptyState text>`, the shared piece in 16 files; videos/page alone writes a bare `<p>`.
- [x] item head and secondary lines — a flex head row with the `<h3>` name and the status pill beside it, as in sub-event-cards `.subEventHead`. This is level 5: sub-event-cards (1ca5582) is newer than EventListRow (7b2c805), which puts its pill in a side column. Name type has no convention (EventListRow 20px/800/1.25; sub-event 16px/800/uppercase), so the newer one is used: 16px/800/uppercase. Club, note from the organisers, and dates use 13px `var(--color-text-muted)`, the majority: 4 of 5 positions across 3 files (`.subEventFormat`, `.club`, `.count`, ranking `.note`) against `.place` at 14px. Dates go through `lib/format-date-time.ts` (`formatInstantDate(iso, locale, timeZone)`), the shared helper: 23 component/page files use it, and 4 write `Intl.DateTimeFormat` by hand (account-panel, home-news, article-card, news/[slug]). The birth date is shown `DD/MM/YYYY` through `new-profile-form-state`, as the phase asks.
- [x] status — `RegistrationStatusPill` (and the claim status) renders the shared `<StatusPill variant label>`, with the variant taken from `account-status-tone`. It never writes its own pill markup. Shared piece: 11 files import StatusPill, and 1 writes a pill by hand (`.soon` in ranking-accordion). The 6 existing variants have no pending (warning) or rejected tone; see Question 2. If that question is not answered, map onto the existing variants: PENDING→`upcoming`, APPROVED→`official`, REJECTED/REVOKED→`completed`, CANCELLED→`scheduled`.
- [x] forms (claim, new profile, lookup, register, cancel) — `useAuthAction` + `<form action>` + `className={styles.form}` from `auth/auth-form.module.css`. The form starts with `<input type="hidden" name="locale">`, which 8 of 8 form files have; the phase's ids are hidden inputs after it. Text, date and search fields use `<AuthField>` (label, hint, error, `aria-describedby`): date as `type="date" max={today} hint=…`, lookup as `type="search"`. Messages use `<AuthFormMessages>`. These are the shared pieces from phase-07, used in 7 auth files. `account.module.css` composes `field`/`control`/`error`/`success` and never declares them again. FilterForm's date/search control (height 40px, uppercase label) is not used: it is a GET filter, 1 file.
- [x] select and radio — a position no member has. Sub-event and own player use a native `<select className={control}>` in the same `.field` grid as AuthField: `<label htmlFor>`, hint/error ids, `aria-invalid`. AuthField settles both how it works and its values; the only `<select>` in the bound is FilterForm's (1 file). Gender is a `<fieldset>` + `<legend>` with `<label><input type="radio" name="gender" required>` rows, laid out like sign-up's `.consent`/`.checkbox`, the one existing choice control (1 file). The radio group itself is as the phase asks. `fieldset`/`legend`/`type="radio"` appear 0 times in the bound; the zero is real, because the same search found other matches. Where the select/radio piece lives: see Question 1.
- [x] buttons — the form submit is `btn-primary ${styles.button}` and shows `copy.common.sending` while pending; the shared class is used in 8 files. Per-item actions ("Đây là tôi", cancel) and the lookup trigger use `btn-outline ${styles.button}`, the shared secondary class (account-panel sign-out). event-list-row's `.cta` is hand-written and not copied. Disabled: the phase asks for "until valid" (level 1), which goes against 8 of 8 forms that disable only while pending. Write `disabled={pending || !valid}`.
- [x] lookup (search and pick) — no member has this. Results go in a `<ul>` inside an `aria-live="polite"` region, as the phase asks (`aria-live` appears 0 times in the bound; messages use `role="status"` in 3 files), with at most 10 rows. Each row shows the name, the club (13px muted) and its `btn-outline` action. In MyPlayersSection the lookup is its own `<form>`, so Enter submits. Inside RegistrationForm the partner lookup cannot be a nested `<form>`: use `<button type="button">` or `formAction` inside the registration form.
- [x] new-profile disclosure — `<details>` + `<summary>{newProfile.toggle}</summary>`, the project's disclosure in 2 of 2 files (main-nav, ranking-accordion-list); `aria-expanded` is used nowhere. After a search with no results it opens through `open` (kept in sync with `onToggle`). Its summary is written like ranking-accordion's: no marker, `cursor: pointer`, focus outline `2px var(--color-data)`.
- [x] confirm, flash, sign-in `next` — cancel asks `window.confirm(copy…)` in the form's `onSubmit` and stops the submit on No. `confirm(` appears 0 times in the bound, so the platform's own dialog is used, as the phase asks. The `registered`/`review` flash and each success are `<p role="status" className={styles.success}>`, like sign-in's `resetDone` banner. The `continueToRegister` banner is written exactly like `resetDone`, and `next` is a hidden input after `locale`. `router.refresh()` runs after a success, as the phase asks.
- [x] event CTA — `<Link className="btn-primary">` in the light main column next to SubEventCards, where P15 places it. The shared class is used in 8 files. The hero's `actions.primary` is not used: it is the dark-surface class, 1 file. NOT_YET_OPEN and CLOSED show a `<p>` in 13px `var(--color-text-muted)`, with the date from `format-date-time` in `event.timezone`. The CTA is hidden in print with `@media print { display: none }`, like the hero actions (event-hero-actions.module.css).
- [x] values and not copied — colour and radius only through tokens (`--color-*`, `--radius-*`). The theme has no spacing tokens apart from the section/gutter values, and the literals (1–40px, including 6, 10 and 14) share no base. So add no spacing literals beyond the composed classes and the card values above. Not copied:
  - from EventListRow: its date column, its side column, its `.cta` button, and its 20px name;
  - from contact: its 680px literal (composed instead) and its `.submit`;
  - ranking's hand-written `.soon` pill;
  - the hero's dark-surface `actions.primary`.

Left out: focus and hover on links and buttons, which the global and btn classes already give. Honeypot: the forms are behind a session, so phase-07's honeypot line does not apply.

## File ownership (this phase only)
- Create `apps/client/src/components/account/`: `my-players-section.tsx`, `player-lookup-form.tsx`, `new-profile-request-form.tsx`, `claim-list-item.tsx`, `my-registrations-section.tsx`, `registration-form.tsx`, `registration-status-pill.tsx`, `account-status-tone.ts`, `registration-form-state.ts`, `new-profile-form-state.ts`, `account.module.css`
- Create `apps/client/src/components/events/event-registration-cta.tsx` (+ `event-registration-cta.module.css` if needed)
- Modify `apps/client/src/components/auth/sign-in-form.tsx` (optional `next` prop → hidden input + banner)
- Tests: `apps/client/tests/unit/{account-status-tone,registration-form-state,new-profile-form-state,event-registration-cta-state}.test.ts`
- Must not touch: pages, `lib/**`, i18n JSON, `site-header.tsx`, `registration-button.tsx`.

## Context Links
- Reuse: `components/auth/{auth-field.tsx,auth-form-messages.tsx,auth-form.module.css,use-auth-action.ts,account-panel.tsx,sign-in-form.tsx}`, `components/events/{sub-event-cards.tsx,event-quick-info.tsx}`, `lib/format-date-time.ts`, `i18n/pick-localized.ts`

## Consumes (from Wave 0, exact)
- Types (P02, `lib/public-account/account-action-types.ts`): `PlayerLookupAction`, `ClaimAction`, `NewProfileClaimAction`, `RegistrationAction`, `CancelRegistrationAction` (all form actions are `AuthAction` from `lib/public-auth/auth-action-state.ts`; field names: claim `locale, playerId`; new profile `locale, fullName, gender ('MALE'|'FEMALE'), birthDate ('YYYY-MM-DD'), club?`; register `locale, eventSlug, subEventId, playerId, partnerId?`; cancel `locale, registrationId`).
- Views (P02): `PublicPlayerLookupItem {id,name,club}`; `PublicClaimView {id, kind:'CLAIM_EXISTING'|'NEW_PROFILE', status, player: PublicPlayerLookupItem|null, proposed: {fullName, gender:'MALE'|'FEMALE'|null, birthDate: string|null, club: string|null}|null, note, createdAt, decidedAt}`; `PublicRegistrationView {id,status,event{slug,name,nameEn},subEvent{code,name,nameEn},players,needsReview,note,entryWithdrawn,byMe,canCancel,createdAt,decidedAt}`; `PublicRegistrationContext {event{slug,name,nameEn,timezone,registration}, windowState, subEvents{id,code,name,nameEn,competitorKind,genderRule,open}[], myPlayers}`; `PublicEventDetail.registration?: {opensAt,closesAt} | null` + existing `subEvents[].drawKinds`, `hasGroups`.
- Fn (P02): `registrationWindowState(window, now)` → `'DISABLED'|'NOT_YET_OPEN'|'OPEN'|'CLOSED'`; `subEventRegistrationOpen(state, hasPublishedDraw)`.
- Copy (P03): `account.players.*`, `account.newProfile.*` (toggle, labels, gender options, birthDate hint, privacy note, kind tag, submitted-values heading, field errors), `account.registrations.*`, `account.register.*`, `account.errors.*`, `event.registration.{cta,opensOn,closesOn,closed}`, `auth.signIn.continueToRegister`.

## Overview
Priority P1. Status: completed (2026-11-29). Open: the 12 unticked UI-consistency items below have no per-item evidence; components covered by client Playwright (online-registration, accessibility). Prop-driven components only (actions/loaders arrive as props; P15 wires them). Never import `lib/public-account/*` implementations.

## Key Insights
- Event CTA is a Server Component with props `{locale, event, now, copy}`; event page reads no session (stays cheap). Link → `/{locale}/account/register/{slug}` (register page handles sign-in + `next`). Visible when window OPEN and ≥1 sub-event without published draw (`drawKinds.length === 0 && !hasGroups`); NOT_YET_OPEN → "Mở đăng ký từ {date}" in `event.timezone`.
- Header `site.registrationUrl` button stays (global external link for events without online registration; BTC clears it when fully online).
- `needsReview` = one neutral sentence; never which rule.
- Lookup is button-triggered (proxy POST ceiling), results in `aria-live` list, max 10.

## Contract produced (consumed by P15)
| Component | Props |
|---|---|
| `MyPlayersSection` | `locale, copy: Dictionary['account'], claims: PublicClaimView[], lookupAction: PlayerLookupAction, claimAction: ClaimAction, newProfileAction: NewProfileClaimAction` |
| `MyRegistrationsSection` | `locale, copy, registrations: PublicRegistrationView[], cancelAction: CancelRegistrationAction, flash?: 'registered' \| 'review'` |
| `RegistrationForm` | `locale, copy, context: PublicRegistrationContext, lookupAction, submitAction: RegistrationAction` |
| `EventRegistrationCta` | `locale, event: PublicEventDetail, now: Date, copy: Dictionary['event']['registration']` |
| `SignInForm` | existing props + `next?: string` |

## Requirements
- `RegistrationForm`: open sub-events only; own player select (`context.myPlayers`; empty → message + link to `/{locale}/account`); partner lookup (purpose `partner`, `subEventId`) only for `competitorKind === 'DOUBLES'`; hidden fields; submit disabled until valid; errors via `AuthFormMessages`.
- `MyRegistrationsSection`: status pill, localized names, players, BTC note, "Bạn được đăng ký cùng" when `!byMe`, cancel (confirm) when `canCancel`, "đã rút" when `entryWithdrawn`.
- `MyPlayersSection`: claims with status + BTC note; lookup + "Đây là tôi"; verify hint; `router.refresh()` after success.
- `NewProfileRequestForm` (inside `MyPlayersSection`, decided 2026-11-29): disclosure button `newProfile.toggle` below the lookup (always available, auto-expanded hint after a search with no results); fields fullName (text, required), gender (radio group, required), birthDate (`<input type="date">`, required, `max` = today, hint "Cần ngày sinh đầy đủ để xếp nhóm tuổi"), club (optional); privacy note; submit → `router.refresh()`, form resets.
- `ClaimListItem`: CLAIM_EXISTING → player name/club; NEW_PROFILE → tag `newProfile.kindTag` + submitted values (PENDING: full name, gender, birth date `DD/MM/YYYY`, club; decided: name/club only, then `player` once APPROVED). Own values only; no value goes into URLs or `localStorage`.
- 390 px no overflow; keyboard-only usable; labels + `aria-describedby` like auth forms; no `dangerouslySetInnerHTML`.

## Implementation Steps
0. Apply checklist.
1. Pure helpers (`account-status-tone`, `registration-form-state` (required fields, partner needed), `new-profile-form-state` (required fields, birthDate not in future / not before 1900, `DD/MM/YYYY` display), CTA state fn) + tests.
2. Lookup form, new-profile form, claim list item, players section, registrations section, registration form.
3. Event CTA; sign-in `next`.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test
```

## Todo List
- [x] Step 0 checklist applied
- [x] Helpers + tests
- [x] Sections, forms (registration + new profile), claim item, CTA, sign-in `next`
- [x] Checks green

## Success Criteria
Compiles against W0 types only; P15 wires without prop changes; axe clean in P15.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Drift from site patterns | M×M | Step 0 checklist; reuse auth pieces |
| Wrong timezone in dates | M×L | `format-date-time.ts` with `event.timezone` |

## Security Considerations
No secrets client-side; React escapes BTC notes; submitted DOB rendered only on the owner's `/account` (noindex, session-gated page).

## Next Steps
Feeds P15. Rollback: revert together with P15 pages.

## Lead decisions 2026-11-29 (override the checklist's "if unanswered" fallbacks)
- StatusPill: **option A** (user decision). Add `pending` (use `--color-warning-surface`/`--color-warning-text`) and `rejected` (`--color-primary-text` on its existing light surface) variants to the shared `apps/client/src/components/common/status-pill.tsx` + its CSS module — additive only; the 11 existing users unchanged. P11 owns those two files for this change. `registration-status-pill` renders `StatusPill`.
- Select field: a local component in `components/account/` (user decision). Gender radio group: inline in `new-profile-request-form.tsx`. Card styles: `account.module.css`.
- From W1 results: P10 exports in `apps/client/src/lib/public-account/{claim-actions,registration-actions,player-lookup-action,account-loaders,safe-next-path,account-error-copy}.ts` (signatures in the P10 hand-off: lookupPlayersAction, claimPlayerAction, requestNewProfileAction, submitRegistrationAction → redirects to /{locale}/account?registered=1[&review=1], cancelRegistrationAction; loaders getMyClaims/getMyRegistrations/getRegistrationContext(slug) → null | 'not-found'). Sign-in form must post a hidden `next` field. `requestNewProfileAction` returns validation failures as one form-level `message` (no per-field errors) — render it in the form-level alert. Public event payload omits `registration` when there is no window — treat missing and null the same.
