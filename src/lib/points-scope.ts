/**
 * Which points levels count in calculated statistics. Every stat takes a
 * points scope as a required argument, next to the game. Games pages and the
 * games browser always show every game. Safe to import from client components.
 */
export const POINTS_SCOPES = ["all", "2000"] as const;
export type PointsScope = (typeof POINTS_SCOPES)[number];

/** The full-size points level that the "2000" scope keeps. */
export const FULL_POINTS_LEVEL = 2000;

/** The URL parameter that holds a viewer's choice. */
export const POINTS_PARAM = "points";

export function parsePointsScope(value: unknown): PointsScope | null {
  return value === "all" || value === "2000" ? value : null;
}

export function inPointsScope(points: PointsScope, pointsLevel: number | null): boolean {
  return points === "all" || pointsLevel === FULL_POINTS_LEVEL;
}

/** Keeps games, or anything carrying a game's points level, inside the scope. */
export function forPoints<T extends { pointsLevel: number | null }>(
  points: PointsScope,
  items: T[],
): T[] {
  return points === "all" ? items : items.filter((item) => inPointsScope(points, item.pointsLevel));
}

/** The same, for entries that hold their game, such as one player's side of a game. */
export function entriesForPoints<T extends { game: { pointsLevel: number | null } }>(
  points: PointsScope,
  entries: T[],
): T[] {
  return points === "all"
    ? entries
    : entries.filter((entry) => inPointsScope(points, entry.game.pointsLevel));
}

/* The site default, which an admin sets in /admin */

export const POINTS_SETTING_KEY = "stats_default_points_scope";
export type PointsSetting = "all" | "2000_only";
export const DEFAULT_POINTS_SETTING: PointsSetting = "all";

export function parsePointsSetting(value: unknown): PointsSetting | null {
  return value === "all" || value === "2000_only" ? value : null;
}

export const settingToScope = (setting: PointsSetting): PointsScope =>
  setting === "2000_only" ? "2000" : "all";

/** True when admins should be offered the switch. It never happens on its own. */
export function shouldOfferPointsSwitch(
  fullPointsGames: number,
  setting: PointsSetting,
  threshold: number,
): boolean {
  return setting === "all" && fullPointsGames >= threshold;
}

/**
 * Planning tools (next matchup and the plan roller) aren't statistics. They
 * ask who has played whom and which plans have been used at any size, so
 * they always pass this scope rather than the stats default.
 */
export const PLANNING_POINTS_SCOPE: PointsScope = "all";
