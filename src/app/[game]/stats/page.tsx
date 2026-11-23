import { routeGame, type GameParams } from "@/lib/game-route";
import { AdminView } from "@/components/admin-view";
import { isAdmin } from "@/lib/session";
import type { Metadata } from "next";
import Link from "next/link";
import { gamePath, type LeagueGame } from "@/lib/game-scope";
import { RecordTable } from "@/components/record-table";
import { SampleSize } from "@/components/sample-size";
import { EmptyState } from "@/components/empty-state";
import { EloExplorer } from "@/components/charts/elo-explorer";
import { EloCharts } from "@/components/stats-charts";
import { ChartFrame } from "@/components/ui/chart-frame";
import { StatTile } from "@/components/ui/stat-tile";
import { playerColours } from "@/lib/design/players";
import { PointsScopeControl } from "@/components/points-scope-control";
import { StatsFilterBar } from "@/components/stats-filter-bar";
import { UsageTable } from "@/components/usage-table";
import { withDb } from "@/db";
import { formatDate, formatPercent } from "@/lib/format";
import { fetchGames } from "@/lib/games";
import { fetchListCardNames } from "@/lib/reference/queries";
import { fetchDefaultPointsScope } from "@/lib/site-settings";
import { eloHistory } from "@/lib/stats/elo";
import {
  leagueRecords,
  leagueStreaks,
  leagueTable,
  type GameRecord,
  type Streaks,
} from "@/lib/stats/league";
import { battleplanUsage, tacticCardUsage } from "@/lib/stats/reference-usage";
import {
  handbookYears,
  parseStatsFilters,
  scopeGames,
  statsHref,
} from "@/lib/stats/scope";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stats" };

function RecordCard({
  game,
  title,
  records,
  unit,
}: {
  game: LeagueGame;
  title: string;
  records: GameRecord[];
  unit: string;
}) {
  const shown = records.slice(0, 3);
  return (
    <div className="plate p-3">
      <h3 className="text-xs text-muted">{title}</h3>
      {records.length === 0 ? (
        <p className="text-sm text-muted">No scored games</p>
      ) : (
        <>
          <p className="text-xl font-bold">
            {records[0].value} {unit}
          </p>
          <ul className="mt-1 space-y-1 text-sm">
            {shown.map((record) => (
              <li key={`${record.gameId}-${record.summary}`}>
                <Link href={gamePath(game, `/games/${record.gameId}`)} className="underline underline-offset-2">
                  {record.summary}
                </Link>
                <span className="block text-xs text-muted">
                  {record.label} · {formatDate(record.playedOn)}
                </span>
              </li>
            ))}
          </ul>
          {records.length > shown.length && (
            <p className="mt-1 text-xs text-muted">
              and {records.length - shown.length} more
            </p>
          )}
        </>
      )}
    </div>
  );
}

const currentStreak = (streak: Streaks) => {
  if (!streak.current) return "–";
  const name = { win: "W", loss: "L", tie: "T" }[streak.current.result];
  return `${streak.current.length}${name}`;
};

export default async function StatsPage({
  params,
  searchParams,
}: {
  params: GameParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await routeGame(params);
  const admin = await isAdmin();
  const query = await searchParams;
  const [allGames, cardsByList, defaultPoints] = await withDb((db) =>
    Promise.all([fetchGames(db, game), fetchListCardNames(db, game), fetchDefaultPointsScope(db)]),
  );
  const filters = parseStatsFilters(game, query, defaultPoints);
  const { points } = filters;
  const games = scopeGames(allGames, filters);
  const table = leagueTable(game, points, games);
  const records = leagueRecords(game, points, games);
  const streaks = leagueStreaks(game, points, games);
  const elo = eloHistory(game, points, games);
  const planUsage = battleplanUsage(game, points, games);
  const cardUsage = tacticCardUsage(game, points, games, cardsByList);
  const colours = playerColours(game, games);
  const summaries = Object.fromEntries(
    games.map((item) => [item.id, item.seats.map((seat) => `${seat.player} ${seat.score ?? "–"}`).join(" v ")]),
  );
  const trend = (player: string) => elo.steps.map((step) => step.ratings[player]);
  const leader = table[0];
  const topRating = elo.final[0];
  const playerHref = (player: string) =>
    statsHref(`/players/${encodeURIComponent(player)}`, filters);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div className="space-y-3">
        <h1 className="page-title">Stats</h1>
        <AdminView show={admin} />
        <PointsScopeControl game={game} path="/stats" params={query} points={points} fullPointsGames={games.length} />
        <StatsFilterBar path="/stats" filters={filters} handbooks={handbookYears(game, allGames)} />
        <p className="text-sm text-muted" data-testid="stats-scope">
          Based on {games.length} {games.length === 1 ? "game" : "games"}
        </p>
      </div>

      {games.length === 0 ? (
        <EmptyState title="No games yet">
          Confirmed games will appear here once they&apos;ve been recorded.
        </EmptyState>
      ) : (
      <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="stats-tiles">
        <StatTile label="Games" count={games.length} />
        <StatTile label="Leader" value={leader?.player ?? "–"} accent="var(--color-brass)" detail={leader ? `${formatPercent(leader.tally.winRate)} from ${leader.tally.n} games` : undefined} />
        <StatTile label="Top rating" count={Math.round(topRating?.rating ?? 0)} accent="var(--color-steel)" detail={topRating?.player} />
        <StatTile label="Biggest win" value={records.biggestWins[0] ? `${records.biggestWins[0].value} VP` : "–"} accent="var(--color-win)" detail={records.biggestWins[0]?.summary} />
      </div>

      <section className="space-y-2">
        <h2 className="section-title">League table</h2>
        <RecordTable
          heading="Player"
          testId="league-table"
          rows={table.map((row) => ({
            key: row.player,
            href: playerHref(row.player),
            tally: row.tally,
            trend: trend(row.player),
            trendColour: colours[row.player],
          }))}
        />
      </section>

      {records.scoredGames > 0 && (
      <section className="space-y-2">
        <h2 className="section-title">Records</h2>
        <p className="text-xs text-muted">
          From games with both scores recorded <SampleSize n={records.scoredGames} />
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="records">
          <RecordCard game={game} title="Biggest win" records={records.biggestWins} unit="VP margin" />
          <RecordCard game={game} title="Closest game" records={records.closestGames} unit="VP margin" />
          <RecordCard game={game} title="Highest score" records={records.highestScores} unit="VP" />
          <RecordCard game={game} title="Lowest score" records={records.lowestScores} unit="VP" />
        </div>
      </section>
      )}

      {game === "aos" && (
        <>
          <section className="space-y-2">
            <h2 className="section-title">Battleplans</h2>
            <p className="text-xs text-muted" data-testid="plan-usage-note">
              From <SampleSize n={planUsage.n} />. Every game has one winner, so win rate here is how often the first player won.
              {admin && ` Uses High-confidence plans only. ${planUsage.excluded} with an uncertain or unknown plan are not counted, and ${planUsage.inferredFirst} counted games have an inferred first player.`}
            </p>
            <UsageTable heading="Battleplan" recordHeading="First player W-L-T" rows={planUsage.rows} testId="plan-usage" />
          </section>

          <section className="space-y-2">
            <h2 className="section-title">Battle tactic cards</h2>
            <p className="text-xs text-muted" data-testid="card-usage-note">
              From {cardUsage.n} {cardUsage.n === 1 ? "army" : "armies"}.{" "}
              {admin && `Uses High-confidence lists with two recorded cards. ${cardUsage.excluded} others are not counted. `}
              {cardUsage.mirrorGames > 0 && `Win rates leave out ${cardUsage.mirrorGames} cases where both players took the same card.`}
            </p>
            <UsageTable heading="Card" recordHeading="W-L-T" rows={cardUsage.rows} testId="card-usage" />
          </section>
        </>
      )}

      <section className="space-y-2">
        <h2 className="section-title">Streaks</h2>
        <div className="plate overflow-x-auto" tabIndex={0} role="region" aria-label="Streaks">
          <table className="w-full text-sm" data-testid="streaks">
            <thead className="border-b border-line-strong text-xs">
              <tr>
                <th scope="col" className="px-2 py-1.5 text-left font-semibold">Player</th>
                <th scope="col" className="px-2 py-1.5 text-right font-semibold">Played</th>
                <th scope="col" className="px-2 py-1.5 text-right font-semibold">Best win run</th>
                <th scope="col" className="px-2 py-1.5 text-right font-semibold">Worst loss run</th>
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

      <section className="space-y-2">
        <h2 className="section-title">Elo rating over time</h2>
        <p className="text-xs text-muted">
          Everyone starts at 1000 for the selected games. K=32, and a tie counts as 0.5.
          In each player&apos;s panel, grey lines show the other players.
        </p>
        {elo.steps.length > 1 && (
          <ChartFrame note="Hover or tap a point for that game. Click a point to open it, or pick a player to highlight them.">
            <EloExplorer game={game} steps={elo.steps} final={elo.final} colours={colours} summaries={summaries} />
          </ChartFrame>
        )}
        <h3 className="pt-2 text-sm font-semibold">Each player</h3>
        <EloCharts history={elo} colours={colours} />
      </section>
      </>
      )}
    </main>
  );
}
