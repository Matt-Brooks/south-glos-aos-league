import { notFound } from "next/navigation";
import { parseGame, type LeagueGame } from "./game-scope";

export type GameParams = Promise<{ game: string }>;

/** The game named in the URL. Anything else is a 404. */
export async function routeGame(params: GameParams): Promise<LeagueGame> {
  const game = parseGame((await params).game);
  if (!game) notFound();
  return game;
}

/** For pages built on lists or handbooks, which Spearhead doesn't have. */
export async function requireAos(params: GameParams): Promise<"aos"> {
  const game = await routeGame(params);
  if (game !== "aos") notFound();
  return game;
}
