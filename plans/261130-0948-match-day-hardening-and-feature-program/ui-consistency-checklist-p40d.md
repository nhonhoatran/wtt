now-and-next match section against list section (home "matches now" and event overview "live matches" render the same heading + card list; src/components/{home,events} hold them) — from home-today-matches.tsx, 2 members of 2 candidates (event-live-matches.tsx) in apps/client/src/components, read 2026-12-05

Sized as a refactor across two pages: markup and copy must stay identical; the two sections merge into one shared component, the two old components stay as thin wrappers.

- [ ] section holder — `<section aria-labelledby=id>`; home adds `className="container"`, event overview has none (the event shell already holds it) — 2 of 2, files home-today-matches.tsx, event-live-matches.tsx
- [ ] heading row — shared `SectionHeading` with id, title and a "see all" link to `/{locale}/events/{slug}/matches`; renders `div.head > div > h2.title` (section-heading.module.css, not the global `.section-title`) then `a.link` — 2 of 2; before the merge the piece rendered in 7 files (6 users and the definition; the two sections here counted as 2), after it 5 render it (grep `SectionHeading` in src)
- [ ] heading ids and copy — home `home-matches` / `t.home.matchesNow` / `t.home.allMatches`; event `event-live-matches` / `t.event.overview.liveMatches` / `t.event.overview.allMatches` — as today, passed in as props, not unified (no visible copy change)
- [ ] list — `<ul>` with the shared `cardStyles.list`; home adds `styles.matchGrid` (home-sections.module.css) — 2 of 2 use the base, 1 of 2 the grid; the grid class stays on home only via `listClassName`
- [ ] rows — `<li key=matchNo>` holding the shared `MatchCard` with eventSlug, locale, event timezone, dictionary — 2 of 2 here; `MatchCard` used in 8 files before the merge, 7 after (the two sections become one component; grep `<MatchCard` in src)
- [ ] order and limit — live matches first, then upcoming, cut to the home items-per-section limit — as today, same on both pages
- [ ] empty state — the section is not rendered at all when there are no matches (caller guards `matches.length > 0`) — 2 of 2, kept in the pages
- [ ] failure — an upstream failure of either list yields no matches for that state, no error box — 2 of 2 (`.catch(() => null)`), kept in the shared loader
- [ ] error and not-found boundary — same markup (`main#content`, `h1`, `p`, button/link), copy now from a static `{vi,en}` module instead of the runtime dictionary — as today; the text is asserted equal to the JSON
- [ ] colour, spacing, type — only the existing CSS modules; no new literal, no new class
- [ ] not copied: nothing from outside the two components; the two heading ids, copy keys and the home grid class are particular to each page and must not be merged. The project's shared heading and card pieces are used, nothing hand-written.

Left out: elements identical in every page (landmark roles from `section`), and ranking label wording (no convention to settle; owner decision, default keeps current labels).
