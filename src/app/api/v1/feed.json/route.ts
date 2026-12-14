import { LEAGUE_GAMES } from "@/lib/game-scope";
import { API_ABOUT } from "@/lib/public-api/about";
import { loadApiFactions, loadApiGames, loadApiLists, loadApiPlayers, loadApiUpcoming } from "@/lib/public-api/load";
import { apiJson, apiRoute } from "@/lib/public-api/respond";
import { SITE_NAME } from "@/lib/site";

export const dynamic = "force-dynamic";

/** Everything in one document, for an assistant to read in one go. Each game's data stays separate. */
export function GET(request: Request) {
  return apiRoute(async () => {
    const origin = new URL(request.url).origin;
    const [aos, spearhead, upcoming] = await Promise.all([
      ...LEAGUE_GAMES.map(async (scope) => {
        const [games, players, factions, lists] = await Promise.all([
          loadApiGames(scope, origin),
          loadApiPlayers(scope, origin),
          loadApiFactions(scope, origin),
          loadApiLists(scope),
        ]);
        return scope === "aos" ? { games, players, factions, lists } : { games, players, factions };
      }),
      loadApiUpcoming(origin),
    ]);
    return apiJson({
      league: SITE_NAME,
      site: origin,
      generatedAt: new Date().toISOString(),
      about: API_ABOUT,
      ageOfSigmar: aos,
      spearhead,
      upcoming,
    });
  });
}
