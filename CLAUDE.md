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
- match_confidence (High, Medium, Low, None) says how sure we are a list or plan belongs to a game. Always show it in the UI. Never present a Medium or None match as fact.
- first_player_source says whether first player came from BG Stats or was inferred.
- Game 13 is stored as 24 Mar 2026 but was played on the evening of 23 Mar.
- Round scores exist for 15 of 20 games. Game 16 has round totals only (no objective/tactic split).
- Spearhead games have no lists or round scores. 'Matt (Thom)' is a stand-in profile in some Spearhead games.
- rules_source (index or battletome) is stored per player per game on game_players. A game on or after the faction's battletome release is battletome, otherwise index.
- Re-imports must never change rules_source or rules_source_basis on a game_players row whose basis is manual. Other fields, such as scores, still update from data/. Game 18 is confirmed as a battletome game, so never show a "check this" warning for it.
- Display and group by the canonical faction name, never the raw recorded_faction.

## Conventions
- Every statistic shows its sample size (n). Flag n < 5 as low-sample.
- Mobile-first layouts. Charts must be readable at 380px wide.
- Write tests for all stat calculations and the list parser.
- Never commit secrets.

## Commands

- `pnpm dev`: start the development server on http://localhost:3000
- `pnpm test`: run unit tests once with Vitest
- `pnpm test:e2e`: run Playwright end-to-end tests against a fresh local database on port 3100 (no Neon needed)
- `pnpm lint`: run ESLint
- `pnpm db:push`: push the Drizzle schema to the database in `DATABASE_URL` from `.env.local`
- `pnpm seed`: validate data/ and import it into the database (safe to re-run)
- `pnpm seed --dry-run`: validate data/ and print the summary without a database
- `pnpm db:generate`: regenerate the SQL in drizzle/ after a schema change (the importer tests run against it)
