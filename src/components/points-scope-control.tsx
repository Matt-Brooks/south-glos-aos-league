import type { LeagueGame } from "@/lib/game-scope";
import { pointsScopeHref } from "@/lib/points-href";
import { FULL_POINTS_LEVEL, type PointsScope } from "@/lib/points-scope";
import { PointsScopeCheckbox } from "./points-scope-checkbox";

/**
 * The 'Include all points levels' checkbox at the top of every stats page.
 * Spearhead has no points levels, so it shows nothing there.
 */
export function PointsScopeControl({
  game,
  path,
  params,
  points,
  fullPointsGames,
}: {
  game: LeagueGame;
  /** The page path without the game prefix, such as "/insights". */
  path: string;
  params: Record<string, string | string[] | undefined>;
  points: PointsScope;
  /** Games counted on this page when only 2000-point games are included. */
  fullPointsGames: number;
}) {
  if (game !== "aos") return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="points-scope">
      <PointsScopeCheckbox
        checked={points === "all"}
        allHref={pointsScopeHref(game, path, params, "all")}
        fullHref={pointsScopeHref(game, path, params, "2000")}
      />
      {points === "2000" && (
        <p className="text-sm text-muted" data-testid="points-scope-count">
          Only {FULL_POINTS_LEVEL}-point games count: {fullPointsGames}{" "}
          {fullPointsGames === 1 ? "game" : "games"}.
        </p>
      )}
    </div>
  );
}
