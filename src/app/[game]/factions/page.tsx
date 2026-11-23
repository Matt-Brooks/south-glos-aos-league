import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { PointsScopeControl } from "@/components/points-scope-control";
import { StatsFilterBar } from "@/components/stats-filter-bar";
import { FactionName } from "@/components/ui/badge";
import { withDb } from "@/db";
import { factionColour } from "@/lib/design/factions";
import { routeGame, type GameParams } from "@/lib/game-route";
import { fetchGames } from "@/lib/games";
import { fetchDefaultPointsScope } from "@/lib/site-settings";
import { allPerspectives, handbookYears, parseStatsFilters, scopeGames, statsHref } from "@/lib/stats/scope";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Factions" };

/** Every faction fielded, most fielded first, with who has played it. */
export default async function FactionsPage({
  params,
  searchParams,
}: {
  params: GameParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await routeGame(params);
  const query = await searchParams;
  const [allGames, defaultPoints] = await withDb((db) =>
    Promise.all([fetchGames(db, game), fetchDefaultPointsScope(db)]),
  );
  const filters = parseStatsFilters(game, query, defaultPoints);
  const { points } = filters;
  const games = scopeGames(allGames, filters);

  const byFaction = new Map<string, { armies: number; players: Set<string> }>();
  for (const { seat } of allPerspectives(game, points, games)) {
    if (!seat.faction) continue;
    const row = byFaction.get(seat.faction) ?? { armies: 0, players: new Set<string>() };
    row.armies++;
    row.players.add(seat.player);
    byFaction.set(seat.faction, row);
  }
  const rows = [...byFaction.entries()].sort((a, b) => b[1].armies - a[1].armies || a[0].localeCompare(b[0]));

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div className="space-y-3">
        <h1 className="page-title">Factions</h1>
        <PointsScopeControl game={game} path="/factions" params={query} points={points} fullPointsGames={games.length} />
        <StatsFilterBar path="/factions" filters={filters} handbooks={handbookYears(game, allGames)} />
        <p className="text-sm text-muted" data-testid="faction-count">
          {rows.length} {rows.length === 1 ? "faction" : "factions"} fielded in {games.length}{" "}
          {games.length === 1 ? "game" : "games"}.
        </p>
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No factions yet">Factions appear once games with them are recorded.</EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="factions">
          {rows.map(([faction, row]) => (
            <li key={faction} className="plate plate-hover relative border-l-4 p-3" style={{ borderLeftColor: factionColour(faction) }}>
              <Link
                href={statsHref(`/factions/${encodeURIComponent(faction)}`, filters)}
                className="font-semibold after:absolute after:inset-0 after:rounded-card"
              >
                <FactionName faction={faction} />
              </Link>
              <p className="mt-1 text-sm text-muted">
                {row.armies} {row.armies === 1 ? "army" : "armies"} · {[...row.players].sort().join(", ")}
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
