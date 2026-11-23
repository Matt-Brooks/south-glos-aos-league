/**
 * Age of Sigmar and Spearhead are different games and are never combined.
 * The selected game is the first URL segment and a required argument to every
 * query and statistic. Safe to import from client components.
 */
export const LEAGUE_GAMES = ["aos", "spearhead"] as const;
export type LeagueGame = (typeof LEAGUE_GAMES)[number];

/** The value stored in `games.mode`. */
export type GameMode = "standard" | "spearhead";

export const GAME_LABELS: Record<LeagueGame, string> = {
  aos: "Age of Sigmar",
  spearhead: "Spearhead",
};

/** Only picks where `/` redirects to. The URL always names the game. */
export const GAME_COOKIE = "league_game";

/** The one place that maps a game to its stored value. */
export const modeOf = (game: LeagueGame): GameMode =>
  game === "aos" ? "standard" : "spearhead";

export const gameOfMode = (mode: GameMode): LeagueGame =>
  mode === "standard" ? "aos" : "spearhead";

export const otherGame = (game: LeagueGame): LeagueGame =>
  game === "aos" ? "spearhead" : "aos";

export function parseGame(value: unknown): LeagueGame | null {
  return value === "aos" || value === "spearhead" ? value : null;
}

/** A path inside a game, such as gamePath("aos", "/stats"). */
export function gamePath(game: LeagueGame, path = ""): string {
  return `/${game}${path === "/" ? "" : path}`;
}

export function forGame<T extends { mode: GameMode }>(game: LeagueGame, games: T[]): T[] {
  const mode = modeOf(game);
  return games.filter((item) => item.mode === mode);
}

export function entriesForGame<T extends { game: { mode: GameMode } }>(
  game: LeagueGame,
  entries: T[],
): T[] {
  const mode = modeOf(game);
  return entries.filter((entry) => entry.game.mode === mode);
}

/** Sections that rely on lists or handbooks, which Spearhead doesn't have. */
export const AOS_ONLY_SECTIONS = ["armies", "lists", "units", "season", "plan-roller"] as const;

const isAosOnly = (section: string) =>
  (AOS_ONLY_SECTIONS as readonly string[]).includes(section);

export function gameFromPath(pathname: string): LeagueGame | null {
  return parseGame(pathname.split("/")[1]);
}

/** Where the switch goes: the same section, or its index for a detail page. */
export function switchTarget(pathname: string, target: LeagueGame): string {
  const [, current, section] = pathname.split("/");
  if (!parseGame(current) || !section) return gamePath(target);
  if (target === "spearhead" && isAosOnly(section)) return gamePath(target);
  // Players and factions differ between games, so a detail page goes to the index.
  if (section === "players" || section === "factions") return gamePath(target, `/${section}`);
  if (section === "share") return gamePath(target, "/games");
  return gamePath(target, `/${section}`);
}
