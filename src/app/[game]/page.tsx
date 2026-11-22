import { routeGame, type GameParams } from "@/lib/game-route";
import { GAME_LABELS, gamePath } from "@/lib/game-scope";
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

const QUICK_LINKS = {
  aos: [
    ["/stats", "Full stats"],
    ["/season", "Season recap"],
    ["/next-matchup", "Next matchup"],
    ["/plan-roller", "Roll a battleplan"],
  ],
  spearhead: [
    ["/stats", "Full stats"],
    ["/head-to-head", "Head to head"],
    ["/next-matchup", "Next matchup"],
    ["/games", "All games"],
  ],
} as const;

export default async function Home({ params }: { params: GameParams }) {
  const game = await routeGame(params);
  const games = await withDb((db) => fetchGames(db, game));
  const scoped = scopeGames(games, { game, handbook: null });
  const table = leagueTable(game, scoped);
  const recent = games.slice(0, 3);

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <h1 className="text-2xl font-bold">{GAME_LABELS[game]} league</h1>

      {games.length === 0 ? (
        <EmptyState title="No games yet">
          Confirmed games will appear here once they&apos;ve been recorded.
        </EmptyState>
      ) : (
        <>
          <nav aria-label="Quick links" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {QUICK_LINKS[game].map(([href, label]) => (
              <Link key={href} href={gamePath(game, href)} className="rounded-lg border border-black/20 px-3 py-3 text-center text-sm font-medium dark:border-white/25">
                {label}
              </Link>
            ))}
          </nav>

          {table.length > 0 && (
            <section className="space-y-2" data-testid="home-table">
              <h2 className="text-lg font-semibold">League table</h2>
              <p className="text-xs text-foreground/70">
                {GAME_LABELS[game]} games <SampleSize n={scoped.length} />
              </p>
              <RecordTable
                heading="Player"
                rows={table.map((row) => ({
                  key: row.player,
                  href: gamePath(game, `/players/${encodeURIComponent(row.player)}`),
                  tally: row.tally,
                }))}
              />
            </section>
          )}

          <section className="space-y-2" data-testid="home-recent">
            <h2 className="text-lg font-semibold">Latest games</h2>
            <ul className="divide-y divide-black/10 dark:divide-white/15">
              {recent.map((item) => {
                const winner = winnerLabel(item);
                return (
                  <li key={item.id} className="py-2 text-sm">
                    <Link href={gamePath(game, `/games/${item.id}`)} className="font-medium underline underline-offset-2">
                      {gameTitle(item)}
                    </Link>{" "}
                    <span className="text-foreground/70">{formatDate(item.playedOn)}</span>
                    <p className="break-words">
                      {item.seats.map((seat) => `${seat.player} ${seat.score ?? "–"}`).join(" v ")}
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
