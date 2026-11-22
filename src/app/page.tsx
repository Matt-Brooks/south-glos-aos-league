import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { RecordTable } from "@/components/record-table";
import { SampleSize } from "@/components/sample-size";
import { withDb } from "@/db";
import { formatDate } from "@/lib/format";
import { fetchGames, gameTitle, winnerLabel } from "@/lib/games";
import { leagueTable } from "@/lib/stats/league";
import { scopeGames } from "@/lib/stats/scope";

export const dynamic = "force-dynamic";

const QUICK_LINKS = [
  ["/stats", "Full stats"],
  ["/season", "Season recap"],
  ["/next-matchup", "Next matchup"],
  ["/plan-roller", "Roll a battleplan"],
] as const;

export default async function Home() {
  const games = await withDb((db) => fetchGames(db));
  const standard = scopeGames(games, { mode: "standard", handbook: null });
  const table = leagueTable(standard);
  const recent = games.slice(0, 3);

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <h1 className="text-2xl font-bold">League overview</h1>

      {games.length === 0 ? (
        <EmptyState title="No games yet">
          Confirmed games will appear here once they&apos;ve been recorded.
        </EmptyState>
      ) : (
        <>
          <nav aria-label="Quick links" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {QUICK_LINKS.map(([href, label]) => (
              <Link key={href} href={href} className="rounded-lg border border-black/20 px-3 py-3 text-center text-sm font-medium dark:border-white/25">
                {label}
              </Link>
            ))}
          </nav>

          {table.length > 0 && (
            <section className="space-y-2" data-testid="home-table">
              <h2 className="text-lg font-semibold">League table</h2>
              <p className="text-xs text-foreground/70">
                Standard games <SampleSize n={standard.length} />
              </p>
              <RecordTable
                heading="Player"
                rows={table.map((row) => ({
                  key: row.player,
                  href: `/players/${encodeURIComponent(row.player)}`,
                  tally: row.tally,
                }))}
              />
            </section>
          )}

          <section className="space-y-2" data-testid="home-recent">
            <h2 className="text-lg font-semibold">Latest games</h2>
            <ul className="divide-y divide-black/10 dark:divide-white/15">
              {recent.map((game) => {
                const winner = winnerLabel(game);
                return (
                  <li key={game.id} className="py-2 text-sm">
                    <Link href={`/games/${game.id}`} className="font-medium underline underline-offset-2">
                      {gameTitle(game)}
                    </Link>{" "}
                    <span className="text-foreground/70">{formatDate(game.playedOn)}</span>
                    <p className="break-words">
                      {game.seats.map((seat) => `${seat.player} ${seat.score ?? "–"}`).join(" v ")}
                      {" · "}
                      {winner === "Tie" ? "Tie" : `${winner} won`}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}
