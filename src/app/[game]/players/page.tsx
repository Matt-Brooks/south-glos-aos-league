import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { PointsScopeControl } from "@/components/points-scope-control";
import { RecordTable } from "@/components/record-table";
import { SampleSize } from "@/components/sample-size";
import { StatsFilterBar } from "@/components/stats-filter-bar";
import { withDb } from "@/db";
import { routeGame, type GameParams } from "@/lib/game-route";
import { fetchGames } from "@/lib/games";
import { fetchDefaultPointsScope } from "@/lib/site-settings";
import { leagueStreaks, leagueTable, type Streaks } from "@/lib/stats/league";
import { handbookYears, parseStatsFilters, scopeGames, statsHref } from "@/lib/stats/scope";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Players" };

const currentStreak = (streak: Streaks) => {
  if (!streak.current) return "–";
  const name = { win: "W", loss: "L", tie: "T" }[streak.current.result];
  return `${streak.current.length}${name}`;
};

/** Everyone who has played, in name order. Each record is shown for that player, not as a ranking. */
export default async function PlayersPage({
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
  const byName = <T extends { player: string }>(a: T, b: T) => a.player.localeCompare(b.player);
  const records = leagueTable(game, points, games).sort(byName);
  const streaks = leagueStreaks(game, points, games).sort(byName);
  const playerHref = (player: string) => statsHref(`/players/${encodeURIComponent(player)}`, filters);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div className="space-y-3">
        <h1 className="page-title">Players</h1>
        <PointsScopeControl game={game} path="/players" params={query} points={points} fullPointsGames={games.length} />
        <StatsFilterBar path="/players" filters={filters} handbooks={handbookYears(game, allGames)} />
        <p className="text-sm text-muted" data-testid="stats-scope">
          From {games.length} {games.length === 1 ? "game" : "games"}. Open a player for their factions, units and awards.
        </p>
      </div>

      {games.length === 0 ? (
        <EmptyState title="No games yet">Confirmed games will appear here once they&apos;ve been recorded.</EmptyState>
      ) : (
        <>
          <section className="space-y-2">
            <h2 className="section-title">Each player&apos;s record</h2>
            <RecordTable
              heading="Player"
              testId="players-table"
              rows={records.map((row) => ({ key: row.player, href: playerHref(row.player), tally: row.tally }))}
            />
          </section>

          <section className="space-y-2">
            <h2 className="section-title">Streaks</h2>
            <div className="plate overflow-x-auto" tabIndex={0} role="region" aria-label="Streaks">
              <table className="w-full text-sm" data-testid="streaks">
                <thead className="border-b border-line-strong text-xs">
                  <tr>
                    <th scope="col" className="px-2 py-1.5 text-left font-semibold">Player</th>
                    <th scope="col" className="px-2 py-1.5 text-right font-semibold">Played</th>
                    <th scope="col" className="px-2 py-1.5 text-right font-semibold">Longest win run</th>
                    <th scope="col" className="px-2 py-1.5 text-right font-semibold">Longest loss run</th>
                    <th scope="col" className="px-2 py-1.5 text-right font-semibold">Current</th>
                  </tr>
                </thead>
                <tbody>
                  {streaks.map((streak) => (
                    <tr key={streak.player} className="border-b border-line">
                      <th scope="row" className="px-2 py-1.5 text-left font-medium">{streak.player}</th>
                      <td className="px-2 py-1.5 text-right"><SampleSize n={streak.n} compact /></td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{streak.longestWin}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{streak.longestLoss}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{currentStreak(streak)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
