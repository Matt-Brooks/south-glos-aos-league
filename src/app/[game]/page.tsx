import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { PointsScopeControl } from "@/components/points-scope-control";
import { GameCard } from "@/components/ui/game-card";
import { SectionHeading } from "@/components/ui/section-heading";
import { Sparkline } from "@/components/ui/sparkline";
import { StatTile } from "@/components/ui/stat-tile";
import { withDb } from "@/db";
import { formatPercent } from "@/lib/format";
import { routeGame, type GameParams } from "@/lib/game-route";
import { GAME_LABELS, gamePath } from "@/lib/game-scope";
import { fetchGames } from "@/lib/games";
import { SITE_NAME } from "@/lib/site";
import { fetchDefaultPointsScope } from "@/lib/site-settings";
import { eloHistory } from "@/lib/stats/elo";
import { leagueTable } from "@/lib/stats/league";
import { parseStatsFilters, scopeGames, statsHref } from "@/lib/stats/scope";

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

const head = "px-2 py-2 text-xs font-semibold text-muted";
const th = `${head} text-right`;
const cell = "px-2 py-2.5 tabular-nums whitespace-nowrap";
const td = `${cell} text-right`;

export default async function Home({
  params,
  searchParams,
}: {
  params: GameParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await routeGame(params);
  const query = await searchParams;
  const [games, defaultPoints] = await withDb((db) =>
    Promise.all([fetchGames(db, game), fetchDefaultPointsScope(db)]),
  );
  // The home page has no handbook filter, only the points scope.
  const filters = { ...parseStatsFilters(game, query, defaultPoints), handbook: null };
  const { points } = filters;
  // Cards and standings are stats. The latest and recent games always show every game.
  const scoped = scopeGames(games, filters);
  const table = leagueTable(game, points, scoped);
  const elo = eloHistory(game, points, scoped);
  const ratings = new Map(elo.final.map((row) => [row.player, row.rating]));
  const trend = (player: string) => elo.steps.map((step) => step.ratings[player]);
  const [latest, ...earlier] = games;
  const leader = table[0];

  return (
    <main className="mx-auto max-w-6xl space-y-section px-4 py-6">
      <section className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]" data-testid="home-hero">
        <div className="space-y-4">
          <div>
            <p className="font-display text-lg font-semibold tracking-widest text-ember-soft uppercase">
              {GAME_LABELS[game]}
            </p>
            <h1 className="font-display text-hero font-bold uppercase">{SITE_NAME}</h1>
          </div>
          <PointsScopeControl game={game} path="/" params={query} points={points} fullPointsGames={scoped.length} />
          {leader && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="col-span-2 sm:order-2 sm:col-span-1">
                <StatTile
                  label="League leader"
                  value={leader.player}
                  accent="var(--color-brass)"
                  detail={`${formatPercent(leader.tally.winRate)} from ${leader.tally.n} games`}
                  testId="hero-leader"
                />
              </div>
              <div className="sm:order-1">
                <StatTile label="Games played" count={scoped.length} testId="hero-games" />
              </div>
              <div className="sm:order-3">
                <StatTile
                  label="Top rating"
                  count={Math.round(elo.final[0]?.rating ?? 0)}
                  accent="var(--color-steel)"
                  detail={elo.final[0]?.player}
                  testId="hero-rating"
                />
              </div>
            </div>
          )}
        </div>
        {latest && (
          <div className="space-y-2" data-testid="home-latest">
            <p className="font-display text-base font-semibold tracking-wide text-muted uppercase">Latest result</p>
            <GameCard scope={game} game={latest} />
          </div>
        )}
      </section>

      {games.length === 0 ? (
        <EmptyState title="No games yet">
          Confirmed games will appear here once they&apos;ve been recorded.
        </EmptyState>
      ) : (
        <>
          <section className="space-y-3" data-testid="home-table">
            <SectionHeading
              title="Current standings"
              note={`${GAME_LABELS[game]}, ${scoped.length} ${scoped.length === 1 ? "game" : "games"}`}
              action={
                <Link href={statsHref("/stats", filters)} className="text-sm font-medium text-ember-soft underline underline-offset-2">
                  Full stats
                </Link>
              }
            />
            <div className="plate overflow-x-auto" tabIndex={0} role="region" aria-label="Current standings">
              <table className="w-full text-sm">
                <thead className="border-b border-line-strong">
                  <tr>
                    <th scope="col" className={`${head} w-8 text-center`}>#</th>
                    <th scope="col" className={`${head} text-left`}>Player</th>
                    <th scope="col" className={th}>Played</th>
                    <th scope="col" className={th}>W-L-T</th>
                    <th scope="col" className={th}>Win rate</th>
                    <th scope="col" className={th}>Rating</th>
                    <th scope="col" className={`${th} hidden sm:table-cell`}>Trend</th>
                  </tr>
                </thead>
                <tbody>
                  {table.map((row, index) => (
                    <tr key={row.player} className="border-b border-line last:border-b-0 hover:bg-raised">
                      <td className={`${cell} text-center font-display text-lg font-bold ${index === 0 ? "text-brass" : "text-muted"}`}>
                        {index + 1}
                      </td>
                      <th scope="row" className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                        <Link href={statsHref(`/players/${encodeURIComponent(row.player)}`, filters)} className="underline decoration-line-strong underline-offset-2 hover:text-ember-soft">
                          {row.player}
                        </Link>
                      </th>
                      <td className={td}>{row.tally.n}</td>
                      <td className={td}>{row.tally.wins}-{row.tally.losses}-{row.tally.ties}</td>
                      <td className={`${td} font-semibold`}>{formatPercent(row.tally.winRate)}</td>
                      <td className={td}>{Math.round(ratings.get(row.player) ?? 0)}</td>
                      <td className={`${td} hidden sm:table-cell`}>
                        <Sparkline values={trend(row.player)} colour={index === 0 ? "var(--color-brass)" : "var(--chart-line)"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {earlier.length > 0 && (
            <section className="space-y-3" data-testid="home-recent">
              <SectionHeading
                title="Recent games"
                action={
                  <Link href={gamePath(game, "/games")} className="text-sm font-medium text-ember-soft underline underline-offset-2">
                    All games
                  </Link>
                }
              />
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {earlier.slice(0, 3).map((item) => (
                  <GameCard key={item.id} scope={game} game={item} />
                ))}
              </div>
            </section>
          )}

          <nav aria-label="Quick links" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {QUICK_LINKS[game].map(([href, label]) => (
              <Link
                key={href}
                href={gamePath(game, href)}
                className="plate plate-hover px-3 py-3 text-center font-display text-base font-semibold tracking-wide uppercase hover:text-ember-soft"
              >
                {label}
              </Link>
            ))}
          </nav>
        </>
      )}
    </main>
  );
}
