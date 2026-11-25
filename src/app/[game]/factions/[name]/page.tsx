import { factionColour } from "@/lib/design/factions";
import { routeGame } from "@/lib/game-route";
import { gamePath, otherGame } from "@/lib/game-scope";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { RecordTable } from "@/components/record-table";
import { StatTile } from "@/components/ui/stat-tile";
import { formatPercent } from "@/lib/format";
import { PointsScopeControl } from "@/components/points-scope-control";
import { StatsFilterBar } from "@/components/stats-filter-bar";
import { withDb } from "@/db";
import { FACTIONS } from "@/import/normalise";
import { fetchGames } from "@/lib/games";
import { fetchDefaultPointsScope } from "@/lib/site-settings";
import { factionProfile } from "@/lib/stats/profiles";
import {
  handbookYears,
  parseStatsFilters,
  scopeGames,
  statsHref,
} from "@/lib/stats/scope";

export const dynamic = "force-dynamic";

type Params = Promise<{ game: string; name: string }>;

function decodeName(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return { title: decodeName((await params).name) };
}

export default async function FactionPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await routeGame(params);
  const faction = decodeName((await params).name);
  if (!FACTIONS.some((item) => item.name === faction)) notFound();

  const query = await searchParams;
  const other = otherGame(game);
  const [allGames, otherGames, defaultPoints] = await withDb((db) =>
    Promise.all([fetchGames(db, game), fetchGames(db, other), fetchDefaultPointsScope(db)]),
  );
  const filters = parseStatsFilters(game, query, defaultPoints);
  const { points } = filters;
  const path = `/factions/${encodeURIComponent(faction)}`;
  const fielded = (list: typeof allGames) =>
    list.some((item) => item.seats.some((seat) => seat.faction === faction));
  // Old links to a faction only played in the other game still work.
  if (!fielded(allGames) && fielded(otherGames)) redirect(gamePath(other, path));
  const games = scopeGames(allGames, filters);
  const profile = factionProfile(game, points, faction, games);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div className="space-y-3">
        <Link href={statsHref("/factions", filters)} className="text-sm underline underline-offset-2">
          All factions
        </Link>
        <h1 className="page-title border-l-4 pl-3" style={{ borderLeftColor: factionColour(faction) }}>{faction}</h1>
        <PointsScopeControl
          game={game}
          path={path}
          params={query}
          points={points}
          fullPointsGames={profile.overall.n + profile.mirrorGames}
        />
        <StatsFilterBar path={path} filters={filters} handbooks={handbookYears(game, allGames)} />
      </div>

      {profile.overall.n === 0 && profile.mirrorGames === 0 ? (
        <p className="text-sm text-muted">
          No games with this faction for these filters.
        </p>
      ) : (
        <>
          <section className="space-y-2" data-testid="faction-summary">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <StatTile label="Armies fielded" count={profile.overall.n + profile.mirrorGames * 2} accent={factionColour(faction)} />
              <StatTile label="Players" count={profile.byPlayer.length} accent="var(--color-steel)" />
              <StatTile label="Opponent factions" count={profile.byOpponentFaction.length} accent="var(--color-brass)" />
            </div>
            <p className="text-xs text-muted" data-testid="faction-overall">
              Won {profile.overall.wins} of {profile.overall.n} ({formatPercent(profile.overall.winRate)}), with{" "}
              {profile.overall.losses} lost and {profile.overall.ties} tied.
              {profile.mirrorGames > 0 &&
                ` ${profile.mirrorGames} mirror ${profile.mirrorGames === 1 ? "game isn't" : "games aren't"} counted, because each adds one win and one loss.`}
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="section-title">Who plays it</h2>
            <RecordTable
              heading="Player"
              testId="faction-players"
              rows={profile.byPlayer.map((row) => ({
                key: row.key,
                tally: row.tally,
                href: statsHref(`/players/${encodeURIComponent(row.key)}`, filters),
              }))}
            />
          </section>

          <section className="space-y-2">
            <h2 className="section-title">Opponents faced</h2>
            <RecordTable
              heading="Opponent faction"
              testId="faction-opponents"
              rows={profile.byOpponentFaction.map((row) => ({
                key: row.key,
                accent: factionColour(row.key),
                tally: row.tally,
                href:
                  row.key === "Not recorded"
                    ? undefined
                    : statsHref(`/factions/${encodeURIComponent(row.key)}`, filters),
              }))}
            />
          </section>
        </>
      )}
    </main>
  );
}
