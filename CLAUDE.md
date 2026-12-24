# South Gloucestershire Age of Sigmar League
A website for a four-player Warhammer Age of Sigmar (4th edition) friends league: Matt, Thom, Jonty and Kurt. About 20 games of the main game plus 79 Spearhead games.

## Glossary
- Battleplan: the scenario (e.g. Roiling Roots, Seize the Embers). Has a twist and an underdog ability.
- Underdog: the player behind on victory points at the start of a battle round.
- Battle tactics: two cards chosen per player per game, scored in rounds for 5 VP each.
- Round scoring: 5 battle rounds. Each player scores objective VP plus battle tactic VP per round.
- General's Handbook (GH): yearly rules. We use 2025-26 and 2026-27.
- Points level: 1000, 1250, 1500 or 2000 (the league has been working up).
- List structure: General's Regiment, Regiment 1..n, faction terrain, optional spell/prayer/manifestation lore, optional Army of Renown or Regiments of Renown.

## Data rules
- Source of truth for imports is data/. Importer must be idempotent.
- Trim whitespace on player names (the export has 'Thom ').
- Normalise faction spellings via an alias table (Helsmiths/Helmsmiths of Hashut, Slannesh/Slaanesh).
- Scores are strings in the CSV; parse to ints. winner can be 'Tie'.
- match_confidence (High, Medium, Low, None) says how sure we are a list or plan belongs to a game. Show it to admins only (see Public and admin views).
- first_player_source says whether first player came from BG Stats or was inferred.
- Game 13 is stored as 24 Mar 2026 but was played on the evening of 23 Mar.
- Round scores exist for 15 of 20 games. Game 16 has round totals only (no objective/tactic split).
- Spearhead games have no lists or round scores. 'Matt (Thom)' is a stand-in profile in some Spearhead games.
- rules_source (index or battletome) is stored per player per game on game_players. A game on or after the faction's battletome release is battletome, otherwise index.
- Re-imports must never change rules_source or rules_source_basis on a game_players row whose basis is manual. With `pnpm seed --force`, other fields such as scores still update from data/. Game 18 is confirmed as a battletome game, so never show a "check this" warning for it.
- Gaps in imported games can't be recovered and are accepted as unknown (decided 2026-11-22). Never guess or backfill them. Gaps in games recorded later still appear under To review on `/<game>/needs-attention`, which is admin-only.
- Display and group by the canonical faction name, never the raw recorded_faction.
- `parseList` reads Warhammer app and Sigdex exports, plain or with chat formatting. `cleanLine` strips Discord code fences (Sigdex's default), bold, italics, quotes, escapes, markdown bullets and invisible spaces first. Add any new export format to the format tests in `src/lib/list-parser.test.ts`.
- Ben and 'Matt (Thom)' are other players. Include them in player lists and stats where they have games.
- Inferred first players count in first-turn stats. Only admins see how many were inferred.
- Points in a list are authoritative because they were the points when the game was played. Current unit data must never overwrite them. When they differ, the card shows 'Points in this list: X. Current data: Y.'
- Unit hover data comes from opengameproject/aos-data, which states no licence. The owner accepted that risk on 2026-11-21 (see docs/unit-data-audit.md). Keep the attribution footer on any page showing it, and never claim a licence the source doesn't state.
- Unit data refreshes only when run by hand or from /admin. Never schedule it. All source-specific code stays behind `UnitDataSource` in `src/lib/unit-data`.

## Positioning
- The site is a tracker with fun insights first. Competitive figures stay available but are never featured. Never remove data or calculations to achieve this, only change what is prominent.
- Navigation order: Games, Lists, Units, Insights, Factions, Players, Head to head, then Admin only when signed in (the footer has 'Admin sign in'). Season, armies, plan roller and next matchup are linked from Insights. Needs attention is in the admin bar. The header's **Plan a game** button sits outside the Main nav, so it doesn't change this order.
- The home page order is: hero (league name, games played, lists recorded, latest game, points checkbox, one-click links to the games and lists browsers), the latest games as large `GameDetailCard`s with lists and first-appearance badges, the insight cards led by most taken unit, newest unit, leanest winning list, hero share and reinforced share, then a small league standings strip in name order.
- Elo appears only on a player's own page, as one small figure in their player card. No Elo rankings, charts or rating changes anywhere else. `src/lib/stats/elo.ts` stays.
- No leaderboards or win-rate rankings on the home page or in the navigation. Tables of players or seasons are in name order. Win rates appear only in context, such as a small line on a faction page, never as a headline.
- Never use ranking language on public pages: no 'best', 'top', 'worst', 'leader', 'leaderboard'. Describe instead ('most taken', 'game of the season', 'longest win run'). `e2e/positioning.spec.ts` checks this.
- `/stats` became `/insights` and redirects there with its query. Player records and streaks are on `/players`, and league records on Head to head.

## Game scoping
- Age of Sigmar and Spearhead are different games. Every query, statistic and page is scoped to one game, and nothing may combine them.
- The game is the first URL segment (`/aos/...`, `/spearhead/...`). The `league_game` cookie only picks where `/` redirects.
- Every function in `src/lib/stats` that takes games or results has a required `LeagueGame` first parameter and filters by it. Do the same for any new query or stat. Use `fetchGames(db, game)`, and `fetchGameById` only for a detail page that checks the game matches the URL.
- `src/lib/game-scope.ts` is the only place that maps `aos` to the stored `games.mode` value `standard`.
- Spearhead hides sections with no data and never shows battletome flags, handbook years, battle tactics or unit stats. Armies, lists, season and plan roller are Age of Sigmar only.
- Players appear only under games they have played. The audit log and exports keep both games with a game column.
- V1 URLs redirect through `src/lib/legacy-redirects.ts`. Keep them working.

## Points scope
- Every stat takes an explicit `PointsScope` ('all' | '2000') as a required argument, straight after the `LeagueGame`, and filters by it. Never give it a default value. This covers everything in `src/lib/stats`, `src/lib/insights.ts`, `src/lib/insight-cards`, `src/lib/fun` and the aggregate functions in `src/lib/armies/analysis.ts` (those take it first, and lists count when played in a game inside the scope, via `listsForPoints`). Use `statsGames(game, points, games)` or `statsEntries` to filter, and do the same for any new stat.
- Pages read the scope with `parseStatsFilters(game, params, defaultPoints)`. `?points=all` or `?points=2000` in the URL wins, otherwise the site default from `fetchDefaultPointsScope`. Links keep the scope only when the URL chose it.
- The site default is the `stats_default_points_scope` row in `site_settings` ('all' or '2000_only', 'all' when unset). Only an admin changes it in /admin, through `setPointsDefaultAction`, which writes to audit_log.
- Every Age of Sigmar stats page shows `PointsScopeControl` ('Include all points levels') near the top. Spearhead has no points levels, so it always uses 'all' and shows no checkbox.
- The games browser and game pages always show every game. Next matchup and the plan roller are planning tools and pass `PLANNING_POINTS_SCOPE` ('all').
- When confirmed 2000-point Age of Sigmar games reach `POINTS_DEFAULT_SWITCH_THRESHOLD` (`src/lib/config.ts`), /admin offers a switch to 2000 only. Never change the default automatically.

## Units
- Age of Sigmar only. `units` holds one canonical unit per full entry name, so each loadout ('Infernal Cohort with Hashutite Spears') is its own unit. `base_name` (text before ' with ') is only for the 'Group variants' toggle on `/aos/units` and the 'Variant of' note, never for counting, cards or first appearances.
- `unit_name_aliases` maps every written spelling to a unit. (`unit_aliases` is the separate table that matches names to hover-card unit data.) Names merge automatically only when `unitKey` matches (case, spacing, apostrophes). A likely typo joins the closest unit with status `review` and shows in /admin/units until an admin confirms, separates or moves it. Never create or merge units silently.
- `list_units.name` always keeps the text as written. `unit_id`, `first_seen`, `first_seen_game_id` and `first_seen_new_variant` are derived by `syncUnits` (`src/lib/units/sync.ts`), which runs after imports, admin game and list saves, deletes and restores, and unit data refreshes. It never undoes an admin's decision. `pnpm units:sync` runs it by hand and prints the review report.
- First appearance: the earliest confirmed game whose list includes the unit, by date played, ties to the lower game number. Both players count if they debut a unit in the same game.
- `is_hero` comes from unit data's HERO keyword where a unit matches, otherwise an admin sets it on /admin/units. Manual flags win. Never guess. Cards that depend on it show 'Hero data incomplete' until every unit is classified.
- Unit and list cards (`src/lib/insight-cards/summary.ts`) and the units page count lists matched with High or Medium confidence (`isUsableMatch`). Each card returns null when it has no data, and the page leaves it out.

## Public and admin views
- The data keeps every confidence value and note. This only controls what is displayed.
- The public sees no confidence labels, match or parser notes, sources, or 'inferred' markers. High and Medium matches show nothing.
- The one exception is a Low match: a small flag next to it and a short Data notes panel, on that game's page only.
- Insight cards explain how each figure is calculated and define terms for everyone. Confidence, inferred data and coverage notes stay in the admin notes.
- Admin-only details are decided on the server with `isAdmin` and never sent to the public, including in props to client components or through search.
- `/<game>/needs-attention` returns 404 unless signed in as admin. Pages showing extra details to admins carry the `AdminView` indicator.

## Admin
- Only confirmed, undeleted games appear on the public site or in stats. Use `isPublicGame` in any new public query.
- Every admin write is a server action that calls `requireAdminAction` (session, origin and CSRF) and writes to audit_log. The one exception is planned games (see below), whose writes need the league code instead.
- Editing a game must not raise a match confidence unless that value actually changed.
- The admin password is `ADMIN_PASSWORD` until an admin changes it on /admin. That needs the current password and the new one twice, then a confirmation. A salted scrypt hash (`admin_password_hash` in site_settings) then replaces the variable. See `src/lib/admin-password.ts`.
- Admin session tokens carry a version from the password hash (`sessionVersion`), so changing the password signs out every other device. `isAdmin` looks the version up only when a request has an admin cookie, through a cached lookup cleared on change (`src/lib/admin/session-version.ts`).
- `SECRET_SETTINGS` (`src/lib/secret-settings.ts`) rows are left out of every export and backup. Add any new secret setting there.
- `e2e/zz-admin-password.spec.ts` changes the password, which signs out the shared test session, so it must stay the last data-changing test file.

## Planned games
- Age of Sigmar only. `/aos/upcoming/new` plans a game (date, points defaulting to 2000, and optionally the players), `/aos/upcoming/<id>` collects both lists, and `/aos/upcoming/<id>/score` records it. The home page shows a banner while one is planned.
- Only one game can be planned (open or confirmed) at a time. The `planned_games_one_active` unique index enforces it, the header's Plan a game button hides, and `/aos/upcoming/new` links to the planned game instead.
- Players are saved separately from lists (`setSeatPlayer`), so a game can have its date and players before anyone adds a list. Players are public as soon as they're chosen. Locking uses the seat's saved player, and unlocking keeps it. One phone can fill in and lock both seats.
- Once both lists are revealed, **Share to WhatsApp** sends the game, the battleplan (or 'not chosen yet') and both lists with their tactics, built by `plannedShareText` in `src/lib/planned/share.ts`.
- Viewing is open. Every change (create, date and points, add player, check and lock a list, unlock, battleplan, confirm, cancel, scores) is a server action in `src/app/[game]/upcoming/actions.ts` that calls `requireLeagueAccess()`: same origin, the league code cookie or an admin session, and a per-client rate limit. Each change writes to audit_log, never with a list in it.
- The league code is set on /admin. A salted hash (`league_code_hash`) checks codes, and the `league_access` cookie is signed against it, so changing the code signs every phone out. A copy encrypted with SESSION_SECRET (`league_code_sealed`) lets /admin show the code with a Copy button. It is never stored in plain text. See `src/lib/league-code.ts`.
- Lists are secret until both are locked. They live only in `planned_game_seats`, never in `lists`, and reach a page only through `plannedGameView` (`src/lib/planned/view.ts`), which drops every list until both seats are locked. Never cache or log list text before the reveal.
- Only the phone that locked a list can unlock it (a token in an httpOnly cookie, its hash on the seat), and only before the reveal. The phone gets its token when its list passes the check (`checkListAction`), so it can still unlock if the reply to the lock is lost, and `lockSeat` accepts a retry of the same list with the same token. Admins can **Clear lists**, which empties both seats and the battleplan and sets points back to 2000, keeping the date.
- Lists are checked like the admin wizard's (`checkSeatList`): a recognised faction, within the game's points, the game's handbook, and exactly two of its tactic cards, picked from dropdowns if the list doesn't name them.
- **In-game mode** (`/aos/upcoming/<id>/live`) is a full-screen view (covering the site header and footer, with a cross back to the game page) for a propped-up tablet or phone. It shows each army's player, faction and tactic card names (tap for the three stages), and large unit cards with Move, Health, Save, Control and Ward (tap for the full warscroll in a sheet). It keeps the screen awake and answers unit questions by voice only, through a floating mic. Answers are read aloud unless the device muted them (`live_read_aloud`). Browsers without speech recognition get a note and no mic. The mic sends up to five of the recogniser's guesses (`guessesFrom` in `speech.ts`), and the first that finds a unit wins. Questions go through one `Answerer` (`src/lib/ask`). The rules (`rules.ts`) match names word by word, with spacing ignored and similar sounds folded (`soundKey`), so 'ask her gun true blades' finds Askurgan Trueblades. When `ANTHROPIC_API_KEY` is set, `answerer()` wraps them in `claudeAnswerer`: only when the rules hear no unit, or several, Claude Haiku 5.5 (`claudeUnitResolver`) picks a unit key from the table, or none. It's sent only the guesses and each unit's names, player and faction, never warscrolls or list text. The rules then build the answer from that unit's data, so figures never come from the model. If Claude is unsure, slow (6s timeout) or fails, the rules' answer stands. Without the key (local runs, CI, browser tests) the rules answer alone. Answers come only from unit data and never guess: a unit with no data, or an unclear name, says so. Wards come from the `WARD (n+)` keyword, and conditional wards are quoted with their condition. `askTableAction` needs the league code, has its own rate limit (`requireLeagueAsk`), writes nothing and never logs questions or lists.
- In-game mode opens on a **scoreboard** (`src/components/live/scoreboard.tsx`), with **Scores | Units** in the top bar (`?view=units` keeps Units). It shows the battle round, both running scores and each player's counters. Tapping the round or a score opens round scoring in a sheet. Once all five rounds are scored, **Finish the game** asks who went first and calls `completePlannedAction`.
- Scores saved during a game live on `planned_game_seats` (`rounds`, `tactics_scored`) and `planned_games` (`scoring`, `first_player_id`). They are shown only after the reveal (`PlannedGameView.progress`). `saveProgressAction` saves them from in-game mode or the score page's **Save progress**, only once the battleplan is confirmed. The score page pre-fills from them. Every save sends `base` (what the device started from) with its scores, and `mergeProgress` in `progress.ts` writes only the rounds that changed, so two devices can score at once. `completePlannedAction` also takes `base`, and refuses with `conflict: true` when the saved scores have changed since, so the form loads them to check first.
- The battle round comes from the scores (`battleRound` in `src/lib/planned/progress.ts`): the first round both players haven't scored. Neither has scored it: top. One has: bottom. A blank round is unscored and 0 is scored (split scoring counts objectives, round totals the total).
- Counters are on `planned_game_seats.trackers`: Command Points (0 to 5) always, plus the handbook's `season_trackers` from `data/gh_battleplans_and_tactics.json` (2026-27: Fury Level 0 to 7, Rage Dice from 0 with no maximum, capped at 99). They're shared by every device, saved after a short pause through `setTrackersAction` (league code, its own `requireLeagueTrack` limit, audit_log), and work from the reveal. Command Points start the game at 4, or 5 when the list leaves at least 50 points spare (`startingCommandPoints`, applied by `seatTrackers` in `view.ts` until a value is saved), and go back to 4 the first time the game reaches a battle round (`planned_games.highest_round`), so correcting an old round never resets them. At the same time, a season tracker with `round_start_from` in the handbook file takes that tracker's value (2026-27: Rage Dice set to the Fury Level, which carries over), through `roundStartTrackers` in `progress.ts`. The page polls `liveProgressAction` every 10s to stay in step.
- Client calls to the planned-game actions go through `reach` (`src/lib/planned/reach.ts`), which turns a request that never got an answer (no signal) into a failed result with `offline: true`, so forms keep what was entered instead of falling into the error page. In in-game mode, counter taps that can't be saved stay pending and retry every few seconds and on the browser's `online` event, with a banner (`live-connection`) until they're through.
- Clearing lists also clears saved scores and counters.
- Scoring calls `saveGame` with `sourceKey` `planned:<id>`, so the game is an ordinary confirmed game in the stats straight away. It's listed under Needs attention until an admin marks it checked.

## Fun features
- Each award is one tested function in `src/lib/fun/awards.ts`, with its rule text alongside it.
- A plan is only 'played' on a High-confidence match. Medium or Low is 'possibly played', and games with no known plan are called out.
- Season favourites count only High-confidence lists and plans.
- Season Wrapped (`/aos/wrapped`, `/aos/wrapped/<player>?year=` and its `image.png`) is Age of Sigmar only, one per handbook year, and the latest season is labelled 'so far'. Each part is a function in `src/lib/fun/wrapped.ts` that returns null when there's no data, and the story leaves that slide out. Its favourite unit and battleplan use High-confidence lists and plans only, through `fieldedUnitCounts` in `season.ts`, shared with the season page. It has personal facts only: no Elo, rankings or comparisons with other players. Page and image data come from `loadWrapped` in `src/lib/fun/wrapped-data.ts`.

## What's new
- Release notes live in `RELEASES` in `src/lib/whats-new.ts`, newest first. Add one at the top when a change visible to players ships. Its id is the release date (`YYYY-MM-DD`, then `-2` and so on for a second release that day), and it must sort after every earlier id.
- Each visitor sees the newest release once in a pop-up (`src/components/whats-new.tsx`). It counts as seen as soon as it opens, through the `whats_new_seen` cookie, so dismissing or reloading never brings it back. The root layout decides on the server whether to show it.
- `/whats-new` (linked in the footer) keeps every release. Notes follow the positioning rules: no ranking language.
- Browser tests start with the cookie set, so the pop-up stays out of the way. `e2e/whats-new.spec.ts` clears it to test the pop-up.

## Handbook reference data

- Handbooks, battleplans, battle tactic cards and aliases come only from `data/gh_battleplans_and_tactics.json`. To change them, including adding a new handbook, update that file and run `pnpm seed`. They are never edited in the admin UI.
- The importer fails on any battleplan or tactic name that isn't in the file or its aliases. It never creates one.
- Lists from the admin need exactly two different cards from the game's handbook. Imported lists whose source records no tactics stay blank rather than guessed.

## Performance
- Don't add route-level `loading.tsx` files. In production builds they stopped search-param links from navigating. Use `LinkPending` inside links instead.
- Keep test-only packages out of deployed functions. Check `.next/server/app/**/*.nft.json` if function size grows.
- Public pages and routes read league data through `publicData` in `src/lib/public-data.ts`, a tagged data cache. Stats pages start from `loadStatsPage(game, query)` in `src/lib/stats-page.ts`. Add new public queries to `publicData` rather than calling `withDb` from a public page.
- Every server action that writes calls `refreshPublicData()` (admin actions do it through `refreshSite`), or public pages keep showing the old data for up to an hour. Admin pages and needs-attention read the database directly so admins always see the latest.
- Only data is cached, never a rendered page, so `isAdmin` checks still run per request. Cached results go through `src/lib/cache-codec.ts`, which keeps `Map`, `Set` and `Date`. Each entry must stay under 2 MB, which is the Vercel data cache limit.
- Each build gets a fresh cache (`DATA_CACHE_VERSION` in `next.config.ts`). Changes made outside the site, such as `pnpm seed` against live, show after **Refresh site data** in /admin, or within the hour.
- We're on Next 16 without `cacheComponents`. Turning it on would mean removing every `export const dynamic` and adding Suspense boundaries, so treat it as its own project.

## Public API
- `/api/v1` is a read-only JSON API with no sign-in, for AI assistants and anyone else: `/api/v1/feed.json` (everything), `/api/v1/<game>/games[/<id>]`, `players`, `factions`, `/api/v1/aos/lists[/<id>]` and `/api/v1/upcoming`. `/llms.txt` explains it and is linked from the footer as **Data API**. Routes and the guide text live in `src/lib/public-api/about.ts`, so add any new route there.
- Responses are built only by the allowlist serialisers in `src/lib/public-api/serialise.ts`. Never spread a `GameView`, `SeatView` or list into a response: they carry admin-only fields. A new field is a deliberate addition, with the exact-keys tests in `serialise.test.ts` updated.
- The same rules as the pages apply: only public games, Age of Sigmar and Spearhead kept apart, canonical faction names, public Low-match notes only, no Elo, win rates or result ordering (players and factions in name order), and no unit warscroll data.
- The upcoming game comes from `publicData.publicPlannedGame`, which goes through `plannedGameView` with no seat cookies, so lists, factions and cards appear only after the reveal.
- Data comes from `publicData`. Responses send `Access-Control-Allow-Origin: *` and five-minute CDN caching (`src/lib/public-api/respond.ts`), and failures answer 503 JSON.

## Error pages
- `src/app/error.tsx` handles a page that fails inside the site layout. `src/app/global-error.tsx` handles the root layout failing (such as the database being unreachable) with its own html, fonts and logo.
- Every 404 uses `NotFoundPanel` (`src/components/not-found-panel.tsx`). Pages that call `notFound()` for a missing record have their own `not-found.tsx` beside them saying what's missing (games, lists, players, factions, planned games, Wrapped). Links to Age of Sigmar-only pages use a fixed `href`, others a game-relative `path`.

## Conventions
- Statistics show their count as ordinary information (such as '5 games'). Never style a count as a warning or add low-sample caveats.
- Mobile-first layouts. Charts must be readable at 380px wide.
- Write tests for all stat calculations and the list parser.
- Never commit secrets.

## Local database
- `vercel env pull .env.local --yes` loads the Development variables. They point at the separate Neon database `south-glos-aos-league-dev`, not the live one.
- The app and `pnpm seed` use the pooled `DATABASE_URL`. Drizzle migrations use the direct `DATABASE_URL_UNPOOLED`.
- `pnpm test:e2e` uses a throwaway local database and never touches Neon.

## Deploying
- See `docs/deploy.md`. Migrate the live database before merging any change with a new file in `drizzle/`. Production builds run `scripts/check-migrations.ts` and stop if live is missing a migration. Keep that check in `pnpm build`.
- `vercel.json`'s `ignoreCommand` skips deploys when a commit changes only `docs/`, `e2e/`, `.github/`, Markdown or `data/` (except `data/gh_battleplans_and_tactics.json`, which the site bundles). If deployed code starts reading another file in `data/`, add it to that exception.
- Exports and backups cover every table in `EXPORT_TABLES` (`src/lib/admin/export.ts`). Add each new table there, or to `UNEXPORTED_TABLES` if it must stay out, as planned games do because they hold secret lists. A test fails if it's in neither.
- Backups run nightly from `/api/cron/backup` to a separate private Blob store. Never write them to the public screenshot store. Each successful backup then deletes backup folders older than 60 days (`pruneBackups`), always keeping the newest complete one.


## Design system (Ember Forge)
- The site has one fixed dark theme. There is no theme switcher. Never add `dark:` variants, `prefers-color-scheme` handling or a second palette.
- Tokens live in the `@theme` block of `src/app/globals.css`, because Tailwind 4 has no config file: surfaces (`background`, `surface`, `raised`, `raised-2`, `line`, `line-strong`), text (`foreground`, `muted`), accents (`ember`, `ember-soft`, `on-ember`, `brass`, `steel`, `win`, `loss`), type (`font-display`, `font-sans`, `text-hero`, `text-title`, `text-heading`, `text-stat`), spacing (`card`, `section`), radius (`chip`, `control`, `card`) and shadows (`plate`, `lift`, `ember`). Use tokens, never raw colours.
- Every faction has a colour in `src/lib/design/factions.ts` and a matching `--color-faction-*` token. A test keeps them in step and checks WCAG AA contrast. Use `factionColour`, or `factionHex` where CSS variables aren't available.
- The logo (the Prince of Wales Bridge in a forged hexagon) has one source, `src/lib/design/logo.ts`. `LogoMark` (`src/components/brand/logo-mark.tsx`) draws it in the header, and `logoIconResponse` (`src/lib/design/logo-image.tsx`) makes the PNG icons. `src/app/icon.svg` is the favicon, and a test keeps it identical to `logoSvg()`, so regenerate it after changing the logo. `apple-icon.tsx`, `manifest.ts` (icons at `/app-icon/192` and `/app-icon/512`) and `opengraph-image.tsx` (the default link preview) build on it.
- Reusable components are in `src/components/ui`: `SectionHeading`, `StatTile`, `CountUp`, `Badge`, `FactionName`, `GameCard`, `GameDetailCard`, `ChartFrame`, `LegendSwatch` and `Sparkline`. Headline insight cards use `SummaryCardTile` (a linked `StatTile`), and first appearances use `FirstAppearanceBadge`. The header is `src/components/site-header.tsx`. Use the `plate` and `plate-hover` utilities for cards.
- Motion is subtle and must stop under `prefers-reduced-motion`. Animate shapes only (`chart-draw`, `chart-grow`), never text opacity, so contrast always holds.
- Use only original shapes, icons and textures. Never use Games Workshop logos, artwork or official images.
- Every chart has a table or text alternative and stays readable on a phone. Don't add a chart where a number or table is clearer.
- Interactive charts are client components in `src/components/charts`, built with Visx, such as `RunningScore` (linked table highlight). Sparklines and small multiples stay plain SVG. `playerColours` gives each player a distinct colour from their most-played faction.
- For design review, run a production server and use `node e2e/screens.mjs <folder> <base URL>` to screenshot key pages at 390px and 1440px.

## Commands

- `pnpm dev`: start the development server on http://localhost:3000
- `pnpm test`: run unit tests once with Vitest
- `pnpm test:coverage`: run unit tests with a coverage report
- `pnpm verify`: lint, typecheck and unit tests
- `pnpm verify:all`: everything, including browser tests
- `pnpm test:e2e`: build for production and run Playwright against a fresh local database on port 3100 (no Neon needed). Tag any test that changes data with `@mutates`
- `pnpm lint`: run ESLint
- `pnpm db:migrate`: apply the SQL migrations in drizzle/ using `DATABASE_URL_UNPOOLED`, falling back to `DATABASE_URL`
- `pnpm db:push`: push the Drizzle schema directly. Don't use it on a database with data, because it skips the data steps in migrations
- `pnpm seed`: validate data/ and add new games and lists. Existing ones are left alone, so admin edits survive (safe to re-run)
- `pnpm seed --force`: overwrite existing games and lists from data/, undoing admin edits to them. Status, soft deletes, screenshots, the audit log and manual rules sources are kept
- `pnpm seed --dry-run`: validate data/ and print the summary without a database
- `pnpm units:refresh`: load the latest unit data commit and log what changed (`--force` reloads the same commit)
- `pnpm units:sync`: match list entries to units, refresh first appearances and print the name review report
- `pnpm db:generate`: regenerate the SQL in drizzle/ after a schema change (the importer tests run against it)
