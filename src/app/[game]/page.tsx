import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { SummaryCardTile } from "@/components/insights/summary-card";
import { LinkPending } from "@/components/link-pending";
import { PointsScopeControl } from "@/components/points-scope-control";
import { GameDetailCard } from "@/components/ui/game-card";
import { SectionHeading } from "@/components/ui/section-heading";
import { StatTile } from "@/components/ui/stat-tile";
import { withDb } from "@/db";
import { listsForPoints } from "@/lib/armies/analysis";
import { fetchArmyLists } from "@/lib/armies/data";
import { formatDate } from "@/lib/format";
import { routeGame, type GameParams } from "@/lib/game-route";
import { GAME_LABELS, gamePath } from "@/lib/game-scope";
import { fetchArmies, fetchGames, gameTitle, winnerLabel } from "@/lib/games";
import { heroDataComplete, summaryCards, type SummaryCard } from "@/lib/insight-cards/summary";
import { fetchListCardNames } from "@/lib/reference/queries";
import { SITE_NAME } from "@/lib/site";
import { fetchDefaultPointsScope } from "@/lib/site-settings";
import { leagueTable } from "@/lib/stats/league";
import { parseStatsFilters, scopeGames, statsHref } from "@/lib/stats/scope";

export const dynamic = "force-dynamic";

/** How many recent games get a large card. */
const LATEST_GAMES = 4;

/** The cards that lead the grid, in this order. The rest follow as they come. */
const LEAD_CARDS = [
  "most-taken-unit",
  "newest-unit",
  "leanest-winning-list",
  "hero-share",
  "reinforced-share",
];
/** Already in the hero. */
const HIDDEN_CARDS = ["total-games"];

function orderCards(cards: SummaryCard[]): SummaryCard[] {
  const rank = (card: SummaryCard) => {
    const index = LEAD_CARDS.indexOf(card.id);
    return index === -1 ? LEAD_CARDS.length : index;
  };
  return cards
    .filter((card) => !HIDDEN_CARDS.includes(card.id))
    .map((card, index) => ({ card, index }))
    .sort((a, b) => rank(a.card) - rank(b.card) || a.index - b.index)
    .map(({ card }) => card);
}

const button =
  "inline-flex min-h-10 items-center rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold hover:border-ember hover:text-ember-soft";

export default async function Home({
  params,
  searchParams,
}: {
  params: GameParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await routeGame(params);
  const isStandard = game === "aos";
  const query = await searchParams;
  const [games, lists, cardsByList, defaultPoints] = await withDb((db) =>
    Promise.all([
      fetchGames(db, game),
      isStandard ? fetchArmyLists(db, game) : Promise.resolve([]),
      fetchListCardNames(db, game),
      fetchDefaultPointsScope(db),
    ]),
  );
  // The home page has no handbook filter, only the points scope.
  const filters = { ...parseStatsFilters(game, query, defaultPoints), handbook: null };
  const { points } = filters;

  // The latest games always show, whatever the points scope, like the games browser.
  const latest = games.slice(0, LATEST_GAMES);
  const armies = await withDb((db) =>
    fetchArmies(db, [...new Set(latest.flatMap((item) => item.seats.flatMap((seat) => (seat.listId === null ? [] : [seat.listId]))))]),
  );

  const scoped = scopeGames(games, filters);
  const scopedLists = listsForPoints(points, lists);
  const summary = summaryCards(game, points, { games: scoped, lists, cardsByList }, new Date());
  const cards = orderCards([...summary.units, ...summary.lists, ...summary.games]);
  const heroesKnown = heroDataComplete(lists);
  // In name order: a record for each player, not a ranking.
  const standings = leagueTable(game, points, scoped).sort((a, b) => a.player.localeCompare(b.player));
  const newest = games[0];

  return (
    <main className="mx-auto max-w-6xl space-y-section px-4 py-6">
      <section className="space-y-4" data-testid="home-hero">
        <div className="grid items-end gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="space-y-3">
            <p className="font-display text-lg font-semibold tracking-widest text-ember-soft uppercase">{GAME_LABELS[game]}</p>
            <h1 className="font-display text-hero font-bold uppercase">{SITE_NAME}</h1>
            <div className="flex flex-wrap gap-2" data-testid="home-browse">
              <Link href={gamePath(game, "/games")} className={button}>
                Browse games
                <LinkPending />
              </Link>
              {isStandard && (
                <Link href={gamePath(game, "/lists")} className={button}>
                  Browse lists
                  <LinkPending />
                </Link>
              )}
            </div>
          </div>
          <div className={`grid gap-3 ${isStandard ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2"}`}>
            <StatTile label="Games played" count={scoped.length} testId="hero-games" />
            {isStandard && (
              <StatTile label="Lists recorded" count={scopedLists.length} accent="var(--color-steel)" testId="hero-lists" />
            )}
            {newest && (
              <Link
                href={gamePath(game, `/games/${newest.id}`)}
                className="col-span-2 block min-w-0 rounded-card sm:col-span-1"
                data-testid="hero-latest"
              >
                <StatTile
                  label="Latest game"
                  value={gameTitle(newest)}
                  accent="var(--color-brass)"
                  className="plate-hover h-full"
                  detail={`${formatDate(newest.playedOn)} · ${winnerLabel(newest) === "Tie" ? "Tie" : `${winnerLabel(newest)} won`}`}
                />
              </Link>
            )}
          </div>
        </div>
        <PointsScopeControl game={game} path="/" params={query} points={points} fullPointsGames={scoped.length} />
      </section>

      {games.length === 0 ? (
        <EmptyState title="No games yet">Confirmed games will appear here once they&apos;ve been recorded.</EmptyState>
      ) : (
        <>
          <section className="space-y-3" data-testid="home-latest">
            <SectionHeading
              title={isStandard ? "Latest games and lists" : "Latest games"}
              action={
                <span className="flex gap-3 text-sm font-medium">
                  <Link href={gamePath(game, "/games")} className="text-ember-soft underline underline-offset-2">
                    All games
                  </Link>
                  {isStandard && (
                    <Link href={gamePath(game, "/lists")} className="text-ember-soft underline underline-offset-2">
                      All lists
                    </Link>
                  )}
                </span>
              }
            />
            <div className="grid gap-3 lg:grid-cols-2">
              {latest.map((item) => (
                <GameDetailCard key={item.id} scope={game} game={item} armies={armies} />
              ))}
            </div>
          </section>

          {cards.length > 0 && (
            <section className="space-y-3" data-testid="home-insights">
              <SectionHeading
                title="Insights"
                note="Tap a card for the games or lists behind it."
                action={
                  <Link href={statsHref("/insights", filters)} className="text-sm font-medium text-ember-soft underline underline-offset-2">
                    All insights
                  </Link>
                }
              />
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {cards.map((card) => (
                  <SummaryCardTile key={card.id} card={card} heroDataComplete={heroesKnown} />
                ))}
              </div>
            </section>
          )}

          {standings.length > 0 && (
            <section className="space-y-2" data-testid="home-standings">
              <SectionHeading
                as="h2"
                title="League standings"
                note={`Each player's record from ${scoped.length} ${scoped.length === 1 ? "game" : "games"}, in name order.`}
                action={
                  <Link href={statsHref("/players", filters)} className="text-sm font-medium text-ember-soft underline underline-offset-2">
                    Players
                  </Link>
                }
              />
              <ul className="flex flex-wrap gap-2 text-sm">
                {standings.map((row) => (
                  <li key={row.player}>
                    <Link
                      href={statsHref(`/players/${encodeURIComponent(row.player)}`, filters)}
                      className="inline-flex items-baseline gap-2 rounded-control border border-line bg-surface px-3 py-1.5 hover:border-line-strong"
                    >
                      <span className="font-semibold">{row.player}</span>
                      <span className="text-muted tabular-nums">
                        {row.tally.wins}-{row.tally.losses}-{row.tally.ties}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  );
}
