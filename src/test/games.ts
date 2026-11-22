import type { AppDb } from "../db";
import { fetchGames, type GameView } from "../lib/games";

/** Both games, newest first, for tests that check scoping or whole-league data. */
export async function fetchBothGames(db: AppDb): Promise<GameView[]> {
  const [aos, spearhead] = await Promise.all([
    fetchGames(db, "aos"),
    fetchGames(db, "spearhead"),
  ]);
  return [...aos, ...spearhead].sort(
    (a, b) => b.playedOn.localeCompare(a.playedOn) || b.id - a.id,
  );
}
