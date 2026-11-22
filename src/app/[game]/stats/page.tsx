import { routeGame, type GameParams } from "@/lib/game-route";
import { AdminView } from "@/components/admin-view";
import { isAdmin } from "@/lib/session";
import type { Metadata } from "next";
import Link from "next/link";
import { gamePath, type LeagueGame } from "@/lib/game-scope";
import { RecordTable } from "@/components/record-table";
import { SampleSize } from "@/components/sample-size";
import { EmptyState } from "@/components/empty-state";
import { EloCharts } from "@/components/stats-charts";
import { StatsFilterBar } from "@/components/stats-filter-bar";
import { UsageTable } from "@/components/usage-table";
import { withDb } from "@/db";
import { formatDate } from "@/lib/format";
import { fetchGames } from "@/lib/games";
import { fetchListCardNames } from "@/lib/reference/queries";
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
    <div className="rounded-lg border border-black/10 p-3 dark:border-white/15">
      <h3 className="text-xs text-foreground/70">{title}</h3>
      {records.length === 0 ? (
        <p className="text-sm text-foreground/70">No scored games</p>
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
                <span className="block text-xs text-foreground/70">
                  {record.label} · {formatDate(record.playedOn)}
                </span>
              </li>
            ))}
          </ul>
          {records.length > shown.length && (
            <p className="mt-1 text-xs text-foreground/70">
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
  const filters = parseStatsFilters(game, await searchParams);
  const [allGames, cardsByList] = await withDb((db) =>
    Promise.all([fetchGames(db, game), fetchListCardNames(db, game)]),
  );
  const games = scopeGames(allGames, filters);
  const table = leagueTable(game, games);
  const records = leagueRecords(game, games);
  const streaks = leagueStreaks(game, games);
  const elo = eloHistory(game, games);
  const planUsage = battleplanUsage(game, games);
  const cardUsage = tacticCardUsage(game, games, cardsByList);
  const playerHref = (player: string) =>
    statsHref(`/players/${encodeURIComponent(player)}`, filters);

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <div className="space-y-3">
        <h1 className="text-2xl font-bold">Stats</h1>
        <AdminView show={admin} />
        <StatsFilterBar path="/stats" filters={filters} handbooks={handbookYears(game, allGames)} />
        <p className="text-sm text-foreground/70" data-testid="stats-scope">
          Based on {games.length} {games.length === 1 ? "game" : "games"}
        </p>
      </div>

      {games.length === 0 ? (
        <EmptyState title="No games yet">
          Confirmed games will appear here once they&apos;ve been recorded.
        </EmptyState>
      ) : (
      <>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">League table</h2>
        <RecordTable
          heading="Player"
          testId="league-table"
          rows={table.map((row) => ({
            key: row.player,
            href: playerHref(row.player),
            tally: row.tally,
          }))}
        />
      </section>

      {records.scoredGames > 0 && (
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Records</h2>
        <p className="text-xs text-foreground/70">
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
            <h2 className="text-lg font-semibold">Battleplans</h2>
            <p className="text-xs text-foreground/70" data-testid="plan-usage-note">
              From <SampleSize n={planUsage.n} />. Every game has one winner, so win rate here is how often the first player won.
              {admin && ` Uses High-confidence plans only. ${planUsage.excluded} with an uncertain or unknown plan are not counted, and ${planUsage.inferredFirst} counted games have an inferred first player.`}
            </p>
            <UsageTable heading="Battleplan" recordHeading="First player W-L-T" rows={planUsage.rows} testId="plan-usage" />
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Battle tactic cards</h2>
            <p className="text-xs text-foreground/70" data-testid="card-usage-note">
              From {cardUsage.n} {cardUsage.n === 1 ? "army" : "armies"}.{" "}
              {admin && `Uses High-confidence lists with two recorded cards. ${cardUsage.excluded} others are not counted. `}
              {cardUsage.mirrorGames > 0 && `Win rates leave out ${cardUsage.mirrorGames} cases where both players took the same card.`}
            </p>
            <UsageTable heading="Card" recordHeading="W-L-T" rows={cardUsage.rows} testId="card-usage" />
          </section>
        </>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Streaks</h2>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Streaks">
          <table className="w-full text-sm" data-testid="streaks">
            <thead className="border-b border-black/20 text-xs dark:border-white/25">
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
                <tr key={streak.player} className="border-b border-black/10 dark:border-white/15">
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
        <h2 className="text-lg font-semibold">Elo rating over time</h2>
        <p className="text-xs text-foreground/70">
          Everyone starts at 1000 for the selected games. K=32, and a tie counts as 0.5.
          Grey lines show the other players.
        </p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" data-testid="elo-final">
          {elo.final.map((row) => (
            <li key={row.player} className="inline-flex items-center gap-1.5">
              <span className="font-medium">{row.player}</span>
              <span className="tabular-nums">{Math.round(row.rating)}</span>
              <SampleSize n={row.n} compact />
            </li>
          ))}
        </ul>
        <EloCharts history={elo} />
      </section>
      </>
      )}
    </main>
  );
}
