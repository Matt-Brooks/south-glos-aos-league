import { parseGame } from "@/lib/game-scope";
import { loadApiFactions } from "@/lib/public-api/load";
import { apiJson, apiNotFound, apiRoute } from "@/lib/public-api/respond";

export const dynamic = "force-dynamic";

/** The factions of one game, in name order, with their records. */
export function GET(request: Request, { params }: { params: Promise<{ game: string }> }) {
  return apiRoute(async () => {
    const scope = parseGame((await params).game);
    if (!scope) return apiNotFound();
    return apiJson({ factions: await loadApiFactions(scope, new URL(request.url).origin) });
  });
}
