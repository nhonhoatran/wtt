# UI verify — P20 account "my matches" + schedule-change notes (checklist W3 §D)

Checker: separate agent (not the author). Code: uncommitted worktree `F:/wtt-wt/p20`. Bound: `apps/client` (checklist header). Screenshots: 4 Playwright PNGs (vi, desktop + mobile, SCHEDULED card only).
Reference read: `components/players/player-upcoming-section.tsx`, `player-results-list.tsx` (P19, §C), account sections, `MatchCard`, `StatusPill`, `format-date-time.ts`.

## Matches checklist (no report)
Section order AccountPanel → MyPlayers → MyMatches → Registrations; `<section>` + `.section-title` + `EmptyState account.matches.empty`; event link line `cardEvent` + `text-link` then `MatchCard` (exactly as P19); one list in server order, no sub-headings; caution `StatusPill variant="pending"`; registration h3 → event `text-link`; approved public claim → profile `text-link`; no `AutoRefresh`; dictionaries vi + en; storage wrapped in try/catch, notes set after mount only.

## Differences

```
apps/client/src/components/account/my-matches-section.tsx:20  match list holder
  <ul className={styles.list}> = account .list (single column, gap 12px; account.module.css:13) -> on desktop
  the MatchCard stretches to the full 1360px container (account-matches-desktop.png).
  Every other MatchCard list in the client (6 of 6) is an auto-fill grid: match-card.module.css:102-105 .list
  (minmax(min(100%,320px),1fr), gap 12; events/matches, groups, event-live-matches, home) and
  player-upcoming-section.module.css:1 / player-results.module.css:1 (360px, gap 20) — incl. the §C reference.
  Severity: medium (visible on desktop; mobile identical).
  Also a correction of the checklist: §D line 2 carried the account sections' .list into the match list; the
  account .list holds .card registrations/claims, not MatchCards. Level 6 for MatchCard lists = grid.

apps/client/src/components/account/schedule-change-notes.tsx:39  "Đổi giờ" time text
  formatMatchTime on both sides -> "23:00 01-12 → 23:30 01-12" (date repeated, same day).
  Phase spec Overview example (the request) reads "Đổi giờ: 10:40 → 11:10"; bracket-match-cell.tsx:79 already
  writes clock-only (formatClock) when the day is the same, full formatMatchTime otherwise. Count: 1 file clock-if-same-day
  vs 1 file repeating the date in a range (session-table-schedule.tsx:34) — no convention; judged by the request.
  Severity: low.

apps/client/src/components/account/schedule-change-notes.tsx:28,43  "Đổi bàn" table text
  Uses raw table.code; the same card's MatchCard shows tableName(table, t.schedule.tableCode) (match-card.tsx:32,
  match-display.ts:8) = displayName ?? "Bàn {code}". A table with a displayName reads differently in card and note.
  Severity: low (medium if venues use displayName).

apps/client/src/components/account/my-matches-section.tsx:27  note placement
  Notes render after </article>, outside the card border (screenshot: pill under the card). Checklist §D:
  "a line on the affected card". Reads as belonging to the card visually; not inside the card's article for AT.
  Severity: low (accept or move; MatchCard has no slot today).

apps/client/src/components/account/my-matches-section.tsx:17-18  heading id
  Literal id="my-matches"; the 2 of 2 account sections use useId() (my-registrations-section.tsx:48,
  my-players-section.tsx:44). Unique on the page, works. Severity: very low.

apps/client/src/components/account/my-matches-section.tsx:33  followed-chips line on /account
  FollowedPlayersChips brings its own <section> + <h2 className="result-count"> (14px muted) and .chips margin 0 0 24px,
  so on /account a 4th h2 sits between three .section-title h2s, without .section's margin-top 32px / gap 16px.
  Same piece as /players (as the spec asks: "chips line under MyMatches"). Severity: low; not rendered (no followed
  players in the screenshots).

apps/client/src/i18n/vi.json:679 / en.json:679  section title voice
  "Lịch thi đấu của tôi" / "My matches" — the page's other possessive headings say "của bạn"/"Your"
  ("Tài khoản của bạn", "Hồ sơ VĐV của bạn" / "Your player profiles"). The title is the one the phase spec names,
  so as asked — not a deviation; a person may want one voice. Severity: note.
```

## True, but not this task's
- **"23:00 01-12" format** — `formatMatchTime` (lib/format-date-time.ts:6-15, unchanged here) with `vi-VN` outputs time-first and a hyphen under current ICU (Node ICU 78.3 reproduces `23:00 01-12`; `en-GB` gives `01/12, 23:00`). Its own doc comment says "dd/MM HH:mm". The pill matches the card on the same screen (`23:30 01-12`), and the same string shows on every MatchCard, match table, schedule sheet, venue board, match sidebar/meta (8 call sites). `formatShortDay` (format-date-time.ts:45-50) already works around this with `formatToParts`. Fix once in `formatMatchTime` (build `dd/MM HH:mm` from parts), separately from P20. Severity there: medium (project-wide, reads as an odd date).

## Not evaluated
- Only SCHEDULED + time-changed states rendered; LIVE / OFFICIAL cards, "Đổi bàn" pill, two pills wrapping, followed chips on /account, empty state, en locale: code-checked only.
- Contrast: no new pair (`pending` pill tokens already used by RegistrationStatusPill/status-pill.module.css:33); not measured.
- Focus/keyboard on new links: global `.text-link` styles assumed, not exercised.
- `role="status"` paragraph inserted after mount with content: announcement by screen readers not tested (same pattern as auth-form-messages.tsx:8).

Cost (estimate): 1 page (/account) compared against the P19 player page + 6 MatchCard lists; ~22 project files opened; ~12 searches; 3 screenshots viewed.

## Unresolved questions
1. Match list as grid (like every other MatchCard list) or keep full-width single column on purpose?
2. Same-day time change: clock only ("10:40 → 11:10") as the spec example, or date+time?
