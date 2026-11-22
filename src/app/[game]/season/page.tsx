import { requireAos, type GameParams } from "@/lib/game-route";
import { gamePath } from "@/lib/game-scope";
import { AdminView } from "@/components/admin-view";
import { isAdmin } from "@/lib/session";
import type { Metadata } from "next";
import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import { RecordTable } from "@/components/record-table";
import { SampleSize } from "@/components/sample-size";
import { withDb } from "@/db";
import { fetchArmyLists } from "@/lib/armies/data";
import { formatDate, formatSigned } from "@/lib/format";
import { seasonRecap, type Favourite } from "@/lib/fun/season";
import { fetchAllRounds, fetchGames } from "@/lib/games";
import { handbookYears } from "@/lib/stats/scope";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Season recap" };

function Section({ title, testId, children }: { title: string; testId: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2" data-testid={testId}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function FavouriteList({ items }: { items: Favourite[] }) {
  return (
    <ol className="divide-y divide-black/10 text-sm dark:divide-white/15">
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
  searchParams: Promise<{ year?: string }>;
}) {
  const game = await requireAos(params);
  const admin = await isAdmin();
  const { year: requested } = await searchParams;
  const [games, rounds, lists] = await withDb((db) =>
    Promise.all([fetchGames(db, game), fetchAllRounds(db, game), fetchArmyLists(db, game)]),
  );
  const years = handbookYears(game, games);
  const latest = years[years.length - 1];
  const year = requested && years.includes(requested) ? requested : latest;

  if (!year) {
    return (
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-bold">Season recap</h1>
        <p className="text-sm text-foreground/70">No season has any confirmed games yet.</p>
      </main>
    );
  }
  const recap = seasonRecap(game, games, rounds, lists, year);

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Season {year}{year === latest ? " so far" : ""}</h1>
        <nav aria-label="Season" className="flex flex-wrap gap-2 text-sm">
          {years.map((option) => (
            <Link
              key={option}
              href={gamePath(game, `/season?year=${option}`)}
              aria-current={option === year ? "page" : undefined}
              className={`rounded px-3 py-2 ${option === year ? "bg-foreground text-background" : "border border-black/20 dark:border-white/25"}`}
            >
              {option}
              <LinkPending />
            </Link>
          ))}
        </nav>
        <AdminView show={admin} />
        <p className="text-sm text-foreground/70" data-testid="season-scope">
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
            href: gamePath(game, `/players/${encodeURIComponent(row.player)}?handbook=${year}`),
          }))}
        />
      </Section>

      <Section title="Rating changes" testId="season-ratings">
        <p className="text-xs text-foreground/70">
          Ratings carry over between seasons, so these can differ from the Stats page filtered to one year,
          which restarts everyone at 1000.
        </p>
        <ul className="divide-y divide-black/10 text-sm dark:divide-white/15">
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
        <p className="text-xs text-foreground/70">
          Most lead changes, then the closest result, from the {recap.gamesWithRounds} of {recap.games} games with
          all five rounds recorded.
        </p>
        {recap.bestGame ? (
          <Link href={gamePath(game, `/games/${recap.bestGame.gameId}`)} className="block rounded-lg border border-foreground p-3">
            <span className="block font-semibold">{recap.bestGame.summary}</span>
            <span className="block text-sm text-foreground/70">
              {recap.bestGame.label} · {formatDate(recap.bestGame.playedOn)} · {recap.bestGame.leadChanges}{" "}
              {recap.bestGame.leadChanges === 1 ? "lead change" : "lead changes"} · {recap.bestGame.margin} VP margin
            </span>
          </Link>
        ) : (
          <p className="text-sm text-foreground/70">No game this season has all five rounds recorded.</p>
        )}
      </Section>

      <div className="grid gap-6 md:grid-cols-2">
        <Section title="Favourite units" testId="season-units">
          <p className="text-xs text-foreground/70">
            Games each unit was fielded in, from {recap.armiesCounted} armies.{" "}
            {admin && `High-confidence lists only. ${recap.armiesExcluded} with an uncertain or missing list are not counted.`}
          </p>
          {recap.units.length > 0 ? <FavouriteList items={recap.units} /> : <p className="text-sm text-foreground/70">No lists recorded.</p>}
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
          <p className="text-xs text-foreground/70" data-testid="season-plans-note">
            From {recap.plansCounted} of {recap.games} games.{" "}
            {admin && `High-confidence plans only. ${recap.plansExcluded} with an uncertain or unknown plan are not counted.`}
          </p>
          {recap.plans.length > 0 ? <FavouriteList items={recap.plans} /> : <p className="text-sm text-foreground/70">No plans recorded.</p>}
        </Section>
      </div>
    </main>
  );
}
