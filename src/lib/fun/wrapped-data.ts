import { gamePath } from "../game-scope";
import { POINTS_PARAM } from "../points-scope";
import { publicData } from "../public-data";
import { loadStatsPage } from "../stats-page";
import { handbookYears, type StatsFilters } from "../stats/scope";
import { playerWrapped, wrappedPlayers, wrappedSeasonGames, type PlayerWrapped } from "./wrapped";

type Query = Record<string, string | string[] | undefined>;

/** The summary image, portrait so it fills a phone screen in a chat. */
export const WRAPPED_IMAGE = { width: 1080, height: 1350 };

export interface WrappedPage {
  wrapped: PlayerWrapped;
  filters: StatsFilters;
  /** Every season with games, oldest first. */
  years: string[];
  /** True for the latest season, which may still be going. */
  soFar: boolean;
  /** This player's games in the season when only 2000-point games count, for the points checkbox. */
  fullPointsGames: number;
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() ?? "";

/** The season a Wrapped URL asks for, or the latest season when it names none or an unknown one. */
export function chooseYear(years: string[], query: Query): string | null {
  const requested = one(query.year);
  return years.includes(requested) ? requested : (years.at(-1) ?? null);
}

/** Links for one player's Wrapped, keeping the points scope only when the URL chose it. */
export function wrappedHref(player: string, year: string, filters: StatsFilters, file = ""): string {
  const query = new URLSearchParams({ year });
  if (filters.pointsInUrl) query.set(POINTS_PARAM, filters.points);
  return `${gamePath("aos", `/wrapped/${encodeURIComponent(player)}${file}`)}?${query}`;
}

/** Everything a player's Wrapped page or image needs, or null when they have no game that season. */
export async function loadWrapped(player: string, query: Query): Promise<WrappedPage | null> {
  const [{ games, filters }, roundsByGame, lists] = await Promise.all([
    loadStatsPage("aos", query),
    publicData.rounds("aos"),
    publicData.armyLists("aos"),
  ]);
  const years = handbookYears("aos", games);
  const year = chooseYear(years, query);
  if (!year) return null;
  const firstSeen = await publicData.firstSeen(lists.map((list) => list.id));
  const wrapped = playerWrapped("aos", filters.points, { games, roundsByGame, lists, firstSeen }, player, year);
  if (!wrapped) return null;
  const fullPointsGames = wrappedSeasonGames("aos", "2000", games, year).filter((game) =>
    game.seats.some((seat) => seat.player === player),
  ).length;
  return { wrapped, filters, years, soFar: year === years.at(-1), fullPointsGames };
}

/** Seasons and their players, for the Wrapped index. */
export async function loadWrappedIndex(query: Query) {
  const { games, filters } = await loadStatsPage("aos", query);
  const years = handbookYears("aos", games);
  const year = chooseYear(years, query);
  return {
    filters,
    years,
    year,
    soFar: year !== null && year === years.at(-1),
    players: year ? wrappedPlayers("aos", filters.points, games, year) : [],
    /** The season's games when only 2000-point games count, for the points checkbox. */
    fullPointsGames: year ? wrappedSeasonGames("aos", "2000", games, year).length : 0,
  };
}
