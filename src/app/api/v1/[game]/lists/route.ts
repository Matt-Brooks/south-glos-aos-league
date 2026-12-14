import { parseGame } from "@/lib/game-scope";
import { loadApiLists } from "@/lib/public-api/load";
import { apiJson, apiNotFound, apiRoute } from "@/lib/public-api/respond";

export const dynamic = "force-dynamic";

/** Army lists played in public games. Age of Sigmar only: Spearhead has no lists. */
export function GET(_request: Request, { params }: { params: Promise<{ game: string }> }) {
  return apiRoute(async () => {
    const scope = parseGame((await params).game);
    if (scope !== "aos") return apiNotFound();
    return apiJson({ lists: await loadApiLists(scope) });
  });
}
