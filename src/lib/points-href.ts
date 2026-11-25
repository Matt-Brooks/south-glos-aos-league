import { gamePath, type LeagueGame } from "./game-scope";
import { POINTS_PARAM, type PointsScope } from "./points-scope";

type RawParams = Record<string, string | string[] | undefined>;

/** The same page with the points scope set in the URL, keeping every other filter. */
export function pointsScopeHref(
  game: LeagueGame,
  path: string,
  params: RawParams,
  points: PointsScope,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === POINTS_PARAM || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
  }
  query.set(POINTS_PARAM, points);
  return `${gamePath(game, path)}?${query.toString()}`;
}
