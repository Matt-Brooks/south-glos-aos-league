import { permanentRedirect } from "next/navigation";
import { routeGame, type GameParams } from "@/lib/game-route";
import { gamePath } from "@/lib/game-scope";

/**
 * Stats became Insights. Player records and streaks are on Players, and
 * league records are on Head to head. Old links keep their filters.
 */
export default async function StatsRedirect({
  params,
  searchParams,
}: {
  params: GameParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await routeGame(params);
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, item);
  }
  const text = query.toString();
  permanentRedirect(`${gamePath(game, "/insights")}${text ? `?${text}` : ""}`);
}
