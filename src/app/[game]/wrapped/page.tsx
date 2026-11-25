import type { Metadata } from "next";
import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import { PointsScopeControl } from "@/components/points-scope-control";
import { loadWrappedIndex, wrappedHref } from "@/lib/fun/wrapped-data";
import { requireAos, type GameParams } from "@/lib/game-route";
import { gamePath } from "@/lib/game-scope";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Season Wrapped" };

export default async function WrappedIndexPage({
  params,
  searchParams,
}: {
  params: GameParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await requireAos(params);
  const query = await searchParams;
  const { filters, years, year, soFar, players, fullPointsGames } = await loadWrappedIndex(query);
  const keepPoints = filters.pointsInUrl ? `&points=${filters.points}` : "";

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
      <div className="space-y-2">
        <h1 className="page-title">Season Wrapped{year ? ` ${year}${soFar ? " so far" : ""}` : ""}</h1>
        <p className="text-sm text-muted">
          Each player&apos;s handbook season in numbers: their record, armies, most fielded unit, first appearances and
          the game of their season, with a card to share. Spearhead games have no handbook year, so they aren&apos;t
          included.
        </p>
        {years.length > 1 && (
          <nav aria-label="Season" className="flex flex-wrap gap-2 text-sm">
            {years.map((option) => (
              <Link
                key={option}
                href={`${gamePath(game, "/wrapped")}?year=${option}${keepPoints}`}
                aria-current={option === year ? "page" : undefined}
                className={`rounded px-3 py-2 ${option === year ? "bg-ember text-on-ember" : "border border-line-strong"}`}
              >
                {option}
                <LinkPending />
              </Link>
            ))}
          </nav>
        )}
        {year && (
          <PointsScopeControl
            game={game}
            path="/wrapped"
            params={{ ...query, year }}
            points={filters.points}
            fullPointsGames={fullPointsGames}
          />
        )}
      </div>

      {year && players.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2" data-testid="wrapped-players">
          {players.map((player) => (
            <li key={player}>
              <Link
                href={wrappedHref(player, year, filters)}
                className="plate plate-hover flex min-h-16 items-center justify-between gap-3 p-card font-display text-heading font-semibold"
              >
                <span className="min-w-0 break-words">{player}</span>
                <span className="flex items-center gap-2">
                  <LinkPending />
                  <span aria-hidden="true" className="text-ember">→</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No season has any confirmed games yet.</p>
      )}
    </main>
  );
}
