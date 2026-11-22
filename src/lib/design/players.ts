import { forGame, type LeagueGame } from "../game-scope";
import type { GameView } from "../games";
import { FACTION_COLOURS } from "./factions";

/** Used when a player has no faction colour left to claim. */
const FALLBACKS = ["#f48a3f", "#86c2f5", "#71d9a0", "#e3bd6a", "#ec86d6", "#43cbcd", "#aea9dc", "#cde04f"];

/**
 * One distinct colour per player: their most-played faction's colour, or
 * their next most-played if someone with more games already took it.
 */
export function playerColours(scope: LeagueGame, games: GameView[]): Record<string, string> {
  const byPlayer = new Map<string, Map<string, number>>();
  const played = new Map<string, number>();
  for (const game of forGame(scope, games)) {
    for (const seat of game.seats) {
      played.set(seat.player, (played.get(seat.player) ?? 0) + 1);
      const counts = byPlayer.get(seat.player) ?? new Map<string, number>();
      if (seat.faction && FACTION_COLOURS[seat.faction]) {
        counts.set(seat.faction, (counts.get(seat.faction) ?? 0) + 1);
      }
      byPlayer.set(seat.player, counts);
    }
  }

  const order = [...played.keys()].sort(
    (a, b) => played.get(b)! - played.get(a)! || a.localeCompare(b),
  );
  const taken = new Set<string>();
  const colours: Record<string, string> = {};
  for (const player of order) {
    const favourites = [...(byPlayer.get(player) ?? new Map<string, number>()).entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([faction]) => FACTION_COLOURS[faction]);
    const colour =
      favourites.find((item) => !taken.has(item)) ??
      FALLBACKS.find((item) => !taken.has(item)) ??
      FALLBACKS[taken.size % FALLBACKS.length];
    taken.add(colour);
    colours[player] = colour;
  }
  return colours;
}
