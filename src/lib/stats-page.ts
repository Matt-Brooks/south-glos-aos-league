import type { LeagueGame } from "./game-scope";
import type { GameView } from "./games";
import type { PointsScope } from "./points-scope";
import { publicData } from "./public-data";
import { parseStatsFilters, type StatsFilters } from "./stats/scope";

export interface StatsPageData {
  /** Every public game of this game, before any filter. */
  games: GameView[];
  defaultPoints: PointsScope;
  filters: StatsFilters;
}

/** What every stats page starts with: the game's games and the filters from the URL and site default. */
export async function loadStatsPage(
  game: LeagueGame,
  query: Record<string, string | string[] | undefined>,
): Promise<StatsPageData> {
  const [games, defaultPoints] = await Promise.all([publicData.games(game), publicData.defaultPoints()]);
  return { games, defaultPoints, filters: parseStatsFilters(game, query, defaultPoints) };
}
