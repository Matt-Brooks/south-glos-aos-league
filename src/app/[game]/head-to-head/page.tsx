import { routeGame, type GameParams } from "@/lib/game-route";
import { factionColour } from "@/lib/design/factions";
import { gamePath } from "@/lib/game-scope";
import type { Metadata } from "next";
import { MatrixTable } from "@/components/matrix-table";
import { RecordCards } from "@/components/record-cards";
import { leagueRecords } from "@/lib/stats/league";
import { SampleSize } from "@/components/sample-size";
import { PointsScopeControl } from "@/components/points-scope-control";
import { StatsFilterBar } from "@/components/stats-filter-bar";
import { withDb } from "@/db";
import { fetchGames } from "@/lib/games";
import { FULL_POINTS_LEVEL } from "@/lib/points-scope";
import { fetchDefaultPointsScope } from "@/lib/site-settings";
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
  const query = await searchParams;
  const [allGames, defaultPoints] = await withDb((db) =>
    Promise.all([fetchGames(db, game), fetchDefaultPointsScope(db)]),
  );
  const filters = parseStatsFilters(game, query, defaultPoints);
  const { points } = filters;
  const games = scopeGames(allGames, filters);
  const players = playerMatrix(game, points, games);
  const factions = factionMatrix(game, points, games);

  const gamesHref = (player: string, opponent: string) => {
    const query = new URLSearchParams({ player, opponent });
    if (filters.handbook) query.set("handbook", filters.handbook);
    // The games browser has its own points filter, which matches this scope.
    if (points === "2000") query.set("points", String(FULL_POINTS_LEVEL));
    return `${gamePath(game, "/games")}?${query}`;
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div className="space-y-3">
        <h1 className="page-title">Head to head</h1>
        <PointsScopeControl game={game} path="/head-to-head" params={query} points={points} fullPointsGames={games.length} />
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

      <RecordCards game={game} records={leagueRecords(game, points, games)} />
    </main>
  );
}
