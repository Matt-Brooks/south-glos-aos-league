import { routeGame, type GameParams } from "@/lib/game-route";
import { factionColour } from "@/lib/design/factions";
import { gamePath } from "@/lib/game-scope";
import type { Metadata } from "next";
import { MatrixTable } from "@/components/matrix-table";
import { SampleSize } from "@/components/sample-size";
import { StatsFilterBar } from "@/components/stats-filter-bar";
import { withDb } from "@/db";
import { fetchGames } from "@/lib/games";
import { factionMatrix, playerMatrix } from "@/lib/stats/matrix";
import {
  handbookYears,
  parseStatsFilters,
  scopeGames,
  statsHref,
} from "@/lib/stats/scope";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Head to head" };

export default async function HeadToHeadPage({
  params,
  searchParams,
}: {
  params: GameParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await routeGame(params);
  const filters = parseStatsFilters(game, await searchParams);
  const allGames = await withDb((db) => fetchGames(db, game));
  const games = scopeGames(allGames, filters);
  const players = playerMatrix(game, games);
  const factions = factionMatrix(game, games);

  const gamesHref = (player: string, opponent: string) => {
    const query = new URLSearchParams({ player, opponent });
    if (filters.handbook) query.set("handbook", filters.handbook);
    return `${gamePath(game, "/games")}?${query}`;
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div className="space-y-3">
        <h1 className="page-title">Head to head</h1>
        <StatsFilterBar path="/head-to-head" filters={filters} handbooks={handbookYears(game, allGames)} />
        <p className="text-sm text-muted">
          Records read as row v column, in wins, losses and ties.
        </p>
      </div>

      {players.labels.length > 0 && (
      <section className="space-y-2">
        <h2 className="section-title">Players</h2>
        <p className="text-xs text-muted">
          <SampleSize n={players.n} />. Select a record to see those games.
        </p>
        <MatrixTable
          matrix={players}
          corner="Player"
          testId="player-matrix"
          rowHref={(player) => statsHref(`/players/${encodeURIComponent(player)}`, filters)}
          cellHref={gamesHref}
        />
      </section>
      )}

      {factions.labels.length > 0 && (
      <section className="space-y-2">
        <h2 className="section-title">Factions</h2>
        <p className="text-xs text-muted">
          <SampleSize n={factions.n} /> with a faction on both sides.
        </p>
        <MatrixTable
          matrix={factions}
          corner="Faction"
          testId="faction-matrix"
          verticalHeadings
          rowAccent={factionColour}
          rowHref={(faction) => statsHref(`/factions/${encodeURIComponent(faction)}`, filters)}
        />
      </section>
      )}
    </main>
  );
}
