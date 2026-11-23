import { requireAos, type GameParams } from "@/lib/game-route";
import { gamePath } from "@/lib/game-scope";
import { AdminView } from "@/components/admin-view";
import { isAdmin } from "@/lib/session";
import type { Metadata } from "next";
import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import { PointsScopeControl } from "@/components/points-scope-control";
import { RecordTable } from "@/components/record-table";
import { SampleSize } from "@/components/sample-size";
import { withDb } from "@/db";
import { fetchArmyLists } from "@/lib/armies/data";
import { formatDate, formatSigned } from "@/lib/format";
import { seasonRecap, type Favourite } from "@/lib/fun/season";
import { fetchAllRounds, fetchGames } from "@/lib/games";
import { fetchDefaultPointsScope } from "@/lib/site-settings";
import { handbookYears, parseStatsFilters, statsHref } from "@/lib/stats/scope";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Season recap" };

function Section({ title, testId, children }: { title: string; testId: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2" data-testid={testId}>
      <h2 className="section-title">{title}</h2>
      {children}
    </section>
  );
}

function FavouriteList({ items }: { items: Favourite[] }) {
  return (
    <ol className="divide-y divide-line text-sm">
      {items.map((item) => (
        <li key={item.name} className="flex items-center justify-between gap-2 py-1.5">
          <span className="min-w-0 break-words">{item.name}</span>
          <SampleSize n={item.n} compact />
        </li>
      ))}
    </ol>
  );
}

export default async function SeasonPage({
  params,
  searchParams,
}: {
  params: GameParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await requireAos(params);
  const admin = await isAdmin();
  const query = await searchParams;
  const requested = typeof query.year === "string" ? query.year : undefined;
  const [games, rounds, lists, defaultPoints] = await withDb((db) =>
    Promise.all([
      fetchGames(db, game),
      fetchAllRounds(db, game),
      fetchArmyLists(db, game),
      fetchDefaultPointsScope(db),
    ]),
  );
  // The year is chosen below, so only the points scope comes from these filters.
  const filters = { ...parseStatsFilters(game, query, defaultPoints), handbook: null };
  const { points } = filters;
  const keepPoints = filters.pointsInUrl ? `&points=${points}` : "";
  const years = handbookYears(game, games);
  const latest = years[years.length - 1];
  const year = requested && years.includes(requested) ? requested : latest;

  if (!year) {
    return (
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <h1 className="page-title">Season recap</h1>
        <p className="text-sm text-muted">No season has any confirmed games yet.</p>
      </main>
    );
  }
  const recap = seasonRecap(game, points, games, rounds, lists, year);

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-6">
      <div className="space-y-2">
        <h1 className="page-title">Season {year}{year === latest ? " so far" : ""}</h1>
        <nav aria-label="Season" className="flex flex-wrap gap-2 text-sm">
          {years.map((option) => (
            <Link
              key={option}
              href={gamePath(game, `/season?year=${option}${keepPoints}`)}
              aria-current={option === year ? "page" : undefined}
              className={`rounded px-3 py-2 ${option === year ? "bg-ember text-on-ember" : "border border-line-strong "}`}
            >
              {option}
              <LinkPending />
            </Link>
          ))}
        </nav>
        <AdminView show={admin} />
        <PointsScopeControl game={game} path="/season" params={query} points={points} fullPointsGames={recap.games} />
        <p className="text-sm text-muted" data-testid="season-scope">
          {recap.games} standard games. Spearhead games have no handbook year, so
          they aren&apos;t included.
        </p>
      </div>

      <Section title="Record" testId="season-record">
        <RecordTable
          heading="Player"
          testId="season-table"
          rows={recap.table.map((row) => ({
            key: row.player,
            tally: row.tally,
            href: statsHref(`/players/${encodeURIComponent(row.player)}`, { ...filters, handbook: year }),
          }))}
        />
      </Section>

      <Section title="Rating changes" testId="season-ratings">
        <p className="text-xs text-muted">
          Ratings carry over between seasons, so these can differ from the Stats page filtered to one year,
          which restarts everyone at 1000.
        </p>
        <ul className="divide-y divide-line text-sm">
          {recap.ratings.map((row) => (
            <li key={row.player} data-testid={`rating-${row.player}`} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span className="font-medium">{row.player}</span>
              <span className="flex items-center gap-2 tabular-nums">
                {Math.round(row.start)} to {Math.round(row.end)}
                <span className="font-semibold">{formatSigned(row.change)}</span>
                <SampleSize n={row.n} compact />
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Best game" testId="season-best-game">
        <p className="text-xs text-muted">
          Most lead changes, then the closest result, from the {recap.gamesWithRounds} of {recap.games} games with
          all five rounds recorded.
        </p>
        {recap.bestGame ? (
          <Link href={gamePath(game, `/games/${recap.bestGame.gameId}`)} className="block rounded-lg border border-ember p-3">
            <span className="block font-semibold">{recap.bestGame.summary}</span>
            <span className="block text-sm text-muted">
              {recap.bestGame.label} · {formatDate(recap.bestGame.playedOn)} · {recap.bestGame.leadChanges}{" "}
              {recap.bestGame.leadChanges === 1 ? "lead change" : "lead changes"} · {recap.bestGame.margin} VP margin
            </span>
          </Link>
        ) : (
          <p className="text-sm text-muted">No game this season has all five rounds recorded.</p>
        )}
      </Section>

      <div className="grid gap-6 md:grid-cols-2">
        <Section title="Favourite units" testId="season-units">
          <p className="text-xs text-muted">
            Games each unit was fielded in, from {recap.armiesCounted} armies.{" "}
            {admin && `High-confidence lists only. ${recap.armiesExcluded} with an uncertain or missing list are not counted.`}
          </p>
          {recap.units.length > 0 ? <FavouriteList items={recap.units} /> : <p className="text-sm text-muted">No lists recorded.</p>}
          {recap.playerUnits.length > 0 && (
            <>
              <h3 className="pt-2 text-sm font-semibold">Each player&apos;s most fielded</h3>
              <ul className="space-y-1 text-sm">
                {recap.playerUnits.map((row) => (
                  <li key={row.player} className="break-words">
                    <span className="font-medium">{row.player}:</span> {row.units.join(", ")}{" "}
                    <SampleSize n={row.n} compact />
                  </li>
                ))}
              </ul>
            </>
          )}
        </Section>

        <Section title="Favourite plans" testId="season-plans">
          <p className="text-xs text-muted" data-testid="season-plans-note">
            From {recap.plansCounted} of {recap.games} games.{" "}
            {admin && `High-confidence plans only. ${recap.plansExcluded} with an uncertain or unknown plan are not counted.`}
          </p>
          {recap.plans.length > 0 ? <FavouriteList items={recap.plans} /> : <p className="text-sm text-muted">No plans recorded.</p>}
        </Section>
      </div>
    </main>
  );
}
