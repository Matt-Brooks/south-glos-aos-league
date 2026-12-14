import { parseGame } from "@/lib/game-scope";
import { loadApiGames, loadApiLists } from "@/lib/public-api/load";
import { apiJson, apiNotFound, apiRoute } from "@/lib/public-api/respond";

export const dynamic = "force-dynamic";

/** One public game, with the lists played in it. 404 if it's missing or belongs to the other game. */
export function GET(request: Request, { params }: { params: Promise<{ game: string; id: string }> }) {
  return apiRoute(async () => {
    const { game, id } = await params;
    const scope = parseGame(game);
    if (!scope || !/^\d{1,9}$/.test(id)) return apiNotFound();
    const match = (await loadApiGames(scope, new URL(request.url).origin)).find((g) => g.id === Number(id));
    if (!match) return apiNotFound();
    const listIds = new Set(match.seats.flatMap((seat) => (seat.listId === null ? [] : [seat.listId])));
    const lists = (await loadApiLists(scope)).filter((list) => listIds.has(list.id));
    return apiJson({ game: match, lists });
  });
}
