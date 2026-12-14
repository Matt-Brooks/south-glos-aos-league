import { forGame, type LeagueGame } from "../game-scope";
import { publicData } from "../public-data";
import { apiFactions, apiGame, apiList, apiPlayers, apiUpcoming, gamesByList, type ApiGame, type ApiList } from "./serialise";

/** Every public game in one game, newest first, with rounds and tactics. */
export async function loadApiGames(scope: LeagueGame, origin: string): Promise<ApiGame[]> {
  const [games, rounds, tactics] = await Promise.all([publicData.games(scope), publicData.rounds(scope), publicData.tacticsScored(scope)]);
  return forGame(scope, games).map((game) => apiGame(game, scope, rounds.get(game.id) ?? [], tactics.get(game.id) ?? [], origin));
}

/** Army lists from public Age of Sigmar games. Spearhead has none. */
export async function loadApiLists(scope: LeagueGame): Promise<ApiList[]> {
  if (scope !== "aos") return [];
  const [lists, games] = await Promise.all([publicData.armyLists(scope), publicData.games(scope)]);
  const byList = gamesByList(forGame(scope, games));
  return lists.map((list) => apiList(list, byList.get(list.id) ?? []));
}

export async function loadApiPlayers(scope: LeagueGame, origin: string) {
  return apiPlayers(scope, await publicData.games(scope), origin);
}

export async function loadApiFactions(scope: LeagueGame, origin: string) {
  return apiFactions(scope, await publicData.games(scope), origin);
}

export async function loadApiUpcoming(origin: string) {
  const planned = await publicData.publicPlannedGame();
  return planned ? apiUpcoming(planned.view, planned.cardNames, origin) : null;
}
