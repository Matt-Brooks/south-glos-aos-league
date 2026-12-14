import { loadApiUpcoming } from "@/lib/public-api/load";
import { apiJson, apiRoute } from "@/lib/public-api/respond";

export const dynamic = "force-dynamic";

/** The planned game, or null. Lists appear only once both players have locked theirs. */
export function GET(request: Request) {
  return apiRoute(async () => apiJson({ upcoming: await loadApiUpcoming(new URL(request.url).origin) }));
}
