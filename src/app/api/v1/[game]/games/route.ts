import { parseGame } from "@/lib/game-scope";
import { loadApiGames } from "@/lib/public-api/load";
import { apiJson, apiNotFound, apiRoute } from "@/lib/public-api/respond";

export const dynamic = "force-dynamic";

/** Every public game in one game (aos or spearhead), newest first. */
export function GET(request: Request, { params }: { params: Promise<{ game: string }> }) {
  return apiRoute(async () => {
    const scope = parseGame((await params).game);
    if (!scope) return apiNotFound();
    return apiJson({ games: await loadApiGames(scope, new URL(request.url).origin) });
  });
}
