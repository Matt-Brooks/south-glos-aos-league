import type { GameView, SeatView } from "../games";
import { entriesForGame, forGame, gamePath, modeOf, type LeagueGame } from "../game-scope";
import {
  POINTS_PARAM,
  entriesForPoints,
  forPoints,
  parsePointsScope,
  type PointsScope,
} from "../points-scope";

export interface StatsFilters {
  game: LeagueGame;
  /** Null means all years. Always null for Spearhead, which has no handbook. */
  handbook: string | null;
  /** Which points levels count. Always 'all' for Spearhead, which has no points levels. */
  points: PointsScope;
  /** True when the URL chose the points scope, so links keep it. */
  pointsInUrl: boolean;
}

export type GameResult = "win" | "loss" | "tie";

/** One game seen from one player's side. */
export interface PlayerGame {
  game: GameView;
  seat: SeatView;
  opponent: SeatView;
  result: GameResult;
}

type RawParams = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? "";

/**
 * Reads stats filters. The game comes from the path, never the query. The
 * points scope comes from the URL, or the site default when the URL has none.
 */
export function parseStatsFilters(
  game: LeagueGame,
  params: RawParams,
  defaultPoints: PointsScope,
): StatsFilters {
  const handbook = one(params.handbook);
  const fromUrl = game === "aos" ? parsePointsScope(one(params[POINTS_PARAM])) : null;
  return {
    game,
    handbook: game === "aos" && /^\d{4}-\d{2}$/.test(handbook) ? handbook : null,
    points: game === "aos" ? (fromUrl ?? defaultPoints) : "all",
    pointsInUrl: fromUrl !== null,
  };
}

/** The query string for a set of filters, leaving out anything not chosen. */
export function statsQuery(filters: StatsFilters): string {
  const query = new URLSearchParams();
  if (filters.handbook) query.set("handbook", filters.handbook);
  if (filters.pointsInUrl) query.set(POINTS_PARAM, filters.points);
  return query.toString();
}

/** A link inside the filters' game. `path` has no game prefix. */
export function statsHref(path: string, filters: StatsFilters): string {
  const query = statsQuery(filters);
  const scoped = gamePath(filters.game, path);
  return query ? `${scoped}?${query}` : scoped;
}

export function byDateAscending(a: GameView, b: GameView): number {
  return a.playedOn.localeCompare(b.playedOn) || a.id - b.id;
}

/** One game's games inside a points scope. Every stat starts from this. */
export function statsGames<T extends { mode: GameView["mode"]; pointsLevel: number | null }>(
  scope: LeagueGame,
  points: PointsScope,
  games: T[],
): T[] {
  return forPoints(points, forGame(scope, games));
}

/** The same for entries that hold their game. */
export function statsEntries<T extends { game: Pick<GameView, "mode" | "pointsLevel"> }>(
  scope: LeagueGame,
  points: PointsScope,
  entries: T[],
): T[] {
  return entriesForPoints(points, entriesForGame(scope, entries));
}

/** The games a stats page covers, oldest first, including every player. */
export function scopeGames(games: GameView[], filters: StatsFilters): GameView[] {
  return statsGames(filters.game, filters.points, games)
    .filter((game) => !filters.handbook || game.handbookYear === filters.handbook)
    .sort(byDateAscending);
}

/** Everyone who played this game, in name order. */
export function playersIn(scope: LeagueGame, games: GameView[]): string[] {
  return [
    ...new Set(
      forGame(scope, games).flatMap((game) => game.seats.map((seat) => seat.player)),
    ),
  ].sort();
}

export function handbookYears(scope: LeagueGame, games: GameView[]): string[] {
  return [
    ...new Set(
      forGame(scope, games).flatMap((game) => (game.handbookYear ? [game.handbookYear] : [])),
    ),
  ].sort();
}

export function seatResult(seat: SeatView, opponent: SeatView): GameResult {
  if (seat.isWinner) return "win";
  return opponent.isWinner ? "loss" : "tie";
}

/** Both sides of a two-player game. Empty if it belongs to the other game. */
export function perspectives(scope: LeagueGame, game: GameView): PlayerGame[] {
  if (game.mode !== modeOf(scope) || game.seats.length !== 2) return [];
  const [a, b] = game.seats;
  return [
    { game, seat: a, opponent: b, result: seatResult(a, b) },
    { game, seat: b, opponent: a, result: seatResult(b, a) },
  ];
}

export function allPerspectives(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
): PlayerGame[] {
  return statsGames(scope, points, games).flatMap((game) => perspectives(scope, game));
}

export function playerGames(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
  player: string,
): PlayerGame[] {
  return allPerspectives(scope, points, games).filter(
    (entry) => entry.seat.player === player,
  );
}
