import { parseGame } from "@/lib/game-scope";
import { loadApiLists } from "@/lib/public-api/load";
import { apiJson, apiNotFound, apiRoute } from "@/lib/public-api/respond";

export const dynamic = "force-dynamic";

/** One army list from a public game. */
export function GET(_request: Request, { params }: { params: Promise<{ game: string; id: string }> }) {
  return apiRoute(async () => {
    const { game, id } = await params;
    if (parseGame(game) !== "aos" || !/^\d{1,9}$/.test(id)) return apiNotFound();
    const list = (await loadApiLists("aos")).find((l) => l.id === Number(id));
    return list ? apiJson({ list }) : apiNotFound();
  });
}
