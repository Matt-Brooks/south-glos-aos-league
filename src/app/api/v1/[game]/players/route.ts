import { parseGame } from "@/lib/game-scope";
import { loadApiPlayers } from "@/lib/public-api/load";
import { apiJson, apiNotFound, apiRoute } from "@/lib/public-api/respond";

export const dynamic = "force-dynamic";

/** The players of one game, in name order, with their records. */
export function GET(request: Request, { params }: { params: Promise<{ game: string }> }) {
  return apiRoute(async () => {
    const scope = parseGame((await params).game);
    if (!scope) return apiNotFound();
    return apiJson({ players: await loadApiPlayers(scope, new URL(request.url).origin) });
  });
}
