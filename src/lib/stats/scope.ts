import type { GameView, SeatView } from "../games";

export type StatsMode = "standard" | "spearhead";

export interface StatsFilters {
  mode: StatsMode;
  /** Null means all years. Always null for Spearhead, which has no handbook. */
  handbook: string | null;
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
 * Reads stats filters from the URL. Modes are never combined, because
 * standard and Spearhead scores are on different scales.
 */
export function parseStatsFilters(params: RawParams): StatsFilters {
  const mode: StatsMode = one(params.mode) === "spearhead" ? "spearhead" : "standard";
  const handbook = one(params.handbook);
  return {
    mode,
    handbook:
      mode === "standard" && /^\d{4}-\d{2}$/.test(handbook) ? handbook : null,
  };
}

/** The query string for a set of filters, leaving out the defaults. */
export function statsQuery(filters: StatsFilters): string {
  const query = new URLSearchParams();
  if (filters.mode !== "standard") query.set("mode", filters.mode);
  if (filters.handbook) query.set("handbook", filters.handbook);
  return query.toString();
}

export function statsHref(path: string, filters: StatsFilters): string {
  const query = statsQuery(filters);
  return query ? `${path}?${query}` : path;
}

export function byDateAscending(a: GameView, b: GameView): number {
  return a.playedOn.localeCompare(b.playedOn) || a.id - b.id;
}

/** The games a stats page covers, oldest first, including every player. */
export function scopeGames(
  games: GameView[],
  filters: StatsFilters,
): GameView[] {
  return games
    .filter(
      (game) =>
        game.mode === filters.mode &&
        (!filters.handbook || game.handbookYear === filters.handbook),
    )
    .sort(byDateAscending);
}

/** Everyone who played in these games, in name order. */
export function playersIn(games: GameView[]): string[] {
  return [
    ...new Set(games.flatMap((game) => game.seats.map((seat) => seat.player))),
  ].sort();
}

export function handbookYears(games: GameView[]): string[] {
  return [
    ...new Set(
      games.flatMap((game) => (game.handbookYear ? [game.handbookYear] : [])),
    ),
  ].sort();
}

export function seatResult(seat: SeatView, opponent: SeatView): GameResult {
  if (seat.isWinner) return "win";
  return opponent.isWinner ? "loss" : "tie";
}

/** Both sides of a two-player game. */
export function perspectives(game: GameView): PlayerGame[] {
  if (game.seats.length !== 2) return [];
  const [a, b] = game.seats;
  return [
    { game, seat: a, opponent: b, result: seatResult(a, b) },
    { game, seat: b, opponent: a, result: seatResult(b, a) },
  ];
}

export function playerGames(games: GameView[], player: string): PlayerGame[] {
  return games
    .flatMap(perspectives)
    .filter((entry) => entry.seat.player === player);
}
